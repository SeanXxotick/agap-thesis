import type {
  AlphaReliableSelection,
  MlModelWeights,
  MlPredictionResult,
  RainfallInput,
  ScenarioId,
} from "@/types/agap";

/**
 * Default reliability target alpha for constructing the alpha-reliable
 * scenario uncertainty set (adapted from Daskin, Hesse, & ReVelle, 1997).
 * Mobilization triggers whenever P(normal) < alpha (i.e., P(yr5) + P(yr25) > 1 - alpha = 0.15).
 */
export const ALPHA_RELIABLE_TARGET = 0.85;

/**
 * 24-hour cumulative rainfall thresholds calibrated to official PAGASA
 * 24-Hour Weather Advisory categories (Yellow: 50-100 mm, Orange: 100-200 mm,
 * Red: >200 mm). Distinct from real-time 1h/3h PAGASA HRWS intensity alerts
 * (7.5-15 / 15-30 / >30 mm/hr).
 */
export const PAGASA_24H_ADVISORY_THRESHOLDS = {
  yellowMinMm: 50,
  orangeMinMm: 100,
  redMinMm: 200,
} as const;

export interface StormPreset {
  id: string;
  label: string;
  subtitle: string;
  rainfall: RainfallInput;
  include100yrStress: boolean;
}

export const STORM_PRESETS: StormPreset[] = [
  {
    id: "dry",
    label: "Normal / Fair",
    subtitle: "Light passing showers, roads clear",
    rainfall: { west24h: 12, south24h: 10, north24h: 8, province72h: 28 },
    include100yrStress: false,
  },
  {
    id: "habagat",
    label: "Habagat Monsoon",
    subtitle: "Sustained southwest monsoon (~5-yr lowland flood)",
    rainfall: { west24h: 85, south24h: 72, north24h: 58, province72h: 185 },
    include100yrStress: false,
  },
  {
    id: "typhoon",
    label: "Severe Typhoon (Carina-scale)",
    subtitle: "Heavy 24h + saturated basin (~25-yr flood)",
    rainfall: { west24h: 195, south24h: 170, north24h: 130, province72h: 365 },
    include100yrStress: false,
  },
  {
    id: "extreme",
    label: "Extreme 100-yr Stress Test",
    subtitle: "Catastrophic rainfall + worst-case 100-yr NOAH scenario",
    rainfall: { west24h: 265, south24h: 240, north24h: 210, province72h: 490 },
    include100yrStress: true,
  },
];

/**
 * Exact multinomial logistic regression inference matching scikit-learn's
 * StandardScaler + LogisticRegression(multi_class='multinomial').
 */
export function predictFloodScenario(
  rainfall: RainfallInput,
  model: MlModelWeights
): MlPredictionResult {
  const x = [
    rainfall.west24h,
    rainfall.south24h,
    rainfall.north24h,
    rainfall.province72h,
  ];

  const xStd = x.map((val, idx) => (val - model.means[idx]) / model.stds[idx]);

  const logits = model.classes.map((_, classIdx) => {
    let z = model.intercept[classIdx];
    for (let f = 0; f < xStd.length; f++) {
      z += model.coef[classIdx][f] * xStd[f];
    }
    return z;
  });

  const maxLogit = Math.max(...logits);
  const exps = logits.map((z) => Math.exp(z - maxLogit));
  const sumExp = exps.reduce((a, b) => a + b, 0);
  const probs = exps.map((e) => e / sumExp);

  const probabilities = {
    normal: probs[0],
    yr5: probs[1],
    yr25: probs[2],
  };

  let predictedScenario: "normal" | "yr5" | "yr25" = "normal";
  if (probabilities.yr25 >= probabilities.yr5 && probabilities.yr25 >= probabilities.normal) {
    predictedScenario = "yr25";
  } else if (probabilities.yr5 >= probabilities.normal) {
    predictedScenario = "yr5";
  }

  // 24-Hour Cumulative Rainfall Threshold Baseline calibrated to PAGASA
  // 24-Hour Weather Advisory categories (Yellow 50-100 mm, Orange 100-200 mm, Red >200 mm).
  // Note: Real-time PAGASA HRWS uses 1h/3h intensity (7.5-15 / 15-30 / >30 mm/hr).
  const peak24hMm = Math.max(rainfall.west24h, rainfall.south24h, rainfall.north24h);
  let warning: "None" | "Yellow" | "Orange" | "Red" = "None";
  let mappedScenario: "normal" | "yr5" | "yr25" = "normal";

  if (peak24hMm >= PAGASA_24H_ADVISORY_THRESHOLDS.redMinMm) {
    warning = "Red";
    mappedScenario = "yr25";
  } else if (peak24hMm >= PAGASA_24H_ADVISORY_THRESHOLDS.orangeMinMm) {
    warning = "Orange";
    mappedScenario = "yr5";
  } else if (peak24hMm >= PAGASA_24H_ADVISORY_THRESHOLDS.yellowMinMm) {
    warning = "Yellow";
    mappedScenario = "yr5";
  }

  return {
    predictedScenario,
    probabilities,
    pagasaBaseline: {
      warning,
      mappedScenario,
      peak24hMm,
      ruleLabel: "24h Cumulative Rainfall Baseline (PAGASA Weather Advisory: 50/100/200 mm)",
    },
  };
}

/**
 * Constructs the alpha-reliable uncertainty set (Daskin, Hesse, & ReVelle, 1997)
 * and enforces flood-only operational mobilization semantics:
 *  - Sort the 3 ML classes by descending probability (ties favor higher severity).
 *  - Take the smallest prefix whose cumulative probability >= alpha (default 0.85).
 *  - If normal alone reaches >= alpha AND 100-yr stress test is OFF:
 *      operationalMode = "normal_hq" (remain at Malolos HQ; do not mix 3.7M dry-day
 *      population with flood-exposed demand).
 *  - Otherwise (combined flood risk > 1 - alpha = 0.15, or 100-yr stress toggle ON):
 *      operationalMode = "pre_position" and optimization runs strictly over active
 *      flood scenarios S subset of {yr5, yr25, yr100}.
 *  - Toggling 100-yr adds yr100 as an explicit worst-case stress constraint with
 *    ML probability 0 (avoiding arbitrary distortion of trained ML probabilities).
 */
export function buildAlphaReliableUncertaintySet(
  mlPrediction: MlPredictionResult,
  include100yrStress: boolean,
  alpha: number = ALPHA_RELIABLE_TARGET
): AlphaReliableSelection {
  const severityRank: Record<"normal" | "yr5" | "yr25", number> = {
    yr25: 3,
    yr5: 2,
    normal: 1,
  };

  const ordered = (["normal", "yr5", "yr25"] as const)
    .map((sc) => ({ sc, prob: mlPrediction.probabilities[sc] }))
    .sort((a, b) => {
      if (Math.abs(b.prob - a.prob) > 1e-12) return b.prob - a.prob;
      return severityRank[b.sc] - severityRank[a.sc];
    });

  const rawAlphaSet: ("normal" | "yr5" | "yr25")[] = [];
  let cumProb = 0;
  for (const item of ordered) {
    rawAlphaSet.push(item.sc);
    cumProb += item.prob;
    if (cumProb >= alpha - 1e-12) break;
  }

  const combinedFloodProb = mlPrediction.probabilities.yr5 + mlPrediction.probabilities.yr25;

  const activeFloodSet = new Set<ScenarioId>();
  for (const sc of rawAlphaSet) {
    if (sc === "yr5" || sc === "yr25") {
      activeFloodSet.add(sc);
    }
  }
  if (include100yrStress) {
    activeFloodSet.add("yr100");
  }

  const activeFloodScenarios = Array.from(activeFloodSet);
  const operationalMode = activeFloodScenarios.length === 0 ? "normal_hq" : "pre_position";

  // Most likely active flood scenario (used by Deterministic MCLP baseline Model D)
  let modalFloodScenario: ScenarioId = "normal";
  if (activeFloodScenarios.length > 0) {
    if (activeFloodScenarios.includes("yr25") && activeFloodScenarios.includes("yr5")) {
      modalFloodScenario =
        mlPrediction.probabilities.yr25 >= mlPrediction.probabilities.yr5 ? "yr25" : "yr5";
    } else if (activeFloodScenarios.includes("yr25")) {
      modalFloodScenario = "yr25";
    } else if (activeFloodScenarios.includes("yr5")) {
      modalFloodScenario = "yr5";
    } else {
      modalFloodScenario = "yr100";
    }
  }

  // Keep yr100 ML probability strictly 0 (explicit stress constraint, no probability distortion)
  const scenarioProbabilities: Record<ScenarioId, number> = {
    normal: mlPrediction.probabilities.normal,
    yr5: mlPrediction.probabilities.yr5,
    yr25: mlPrediction.probabilities.yr25,
    yr100: 0,
  };

  return {
    alpha,
    rawAlphaSet,
    activeFloodScenarios,
    operationalMode,
    combinedFloodProb,
    modalFloodScenario,
    scenarioProbabilities,
  };
}
