import type { MlModelWeights, MlPredictionResult, RainfallInput } from "@/types/agap";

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

  // PAGASA Rainfall Advisory baseline rule (for honest ML vs. threshold comparison)
  const peak24hMm = Math.max(rainfall.west24h, rainfall.south24h, rainfall.north24h);
  let warning: "None" | "Yellow" | "Orange" | "Red" = "None";
  let mappedScenario: "normal" | "yr5" | "yr25" = "normal";

  if (peak24hMm >= 180 || rainfall.province72h >= 310) {
    warning = "Red";
    mappedScenario = "yr25";
  } else if (peak24hMm >= 110 || rainfall.province72h >= 210) {
    warning = "Orange";
    mappedScenario = "yr5";
  } else if (peak24hMm >= 45 || rainfall.province72h >= 100) {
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
    },
  };
}
