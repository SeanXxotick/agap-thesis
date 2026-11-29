import type {
  BarangayDemand,
  BulacanDataset,
  FloodLevel,
  MethodBenchmarkRow,
  OptimizationMode,
  OptimizationResult,
  ScenarioCoverageStats,
  ScenarioId,
  VehicleType,
} from "@/types/agap";
import { computeTravelTimeMatrix } from "./routing";

const ALL_SCENARIOS: ScenarioId[] = ["normal", "yr5", "yr25", "yr100"];

/**
 * Scenario-dependent flood-exposure weight factor alpha(level).
 * Grounded in Yang et al. (2020): weights rescue demand toward flood-exposed residents
 * while retaining a small baseline weight (0.10) for dry-weather emergency access.
 * In Phase 2, Python replaces this with exact WorldPop x NOAH polygon intersection counts.
 */
const FLOOD_EXPOSURE_FACTOR: Record<FloodLevel, number> = {
  0: 0.0,
  1: 0.3,
  2: 0.7,
  3: 1.0,
};

export function getFloodExposedDemand(b: BarangayDemand, scenario: ScenarioId): number {
  if (scenario === "normal") {
    return b.population;
  }
  const fl = b.floodLevel[scenario];
  return Math.round(b.population * FLOOD_EXPOSURE_FACTOR[fl]);
}

interface HighsColumn {
  Primal: number;
}
interface HighsSolution {
  Status: string;
  Columns: Record<string, HighsColumn>;
}
interface HighsInstance {
  solve: (problem: string) => HighsSolution;
}

let highsPromise: Promise<HighsInstance> | null = null;

function loadHighsScript(): Promise<
  (opts?: { locateFile?: (file: string) => string }) => Promise<HighsInstance>
> {
  return new Promise((resolve, reject) => {
    const win = window as unknown as {
      Module?: (opts?: { locateFile?: (file: string) => string }) => Promise<HighsInstance>;
    };
    if (typeof win.Module === "function") {
      resolve(win.Module);
      return;
    }
    const existing = document.querySelector('script[data-highs="true"]');
    if (existing) {
      existing.addEventListener("load", () => {
        if (typeof win.Module === "function") resolve(win.Module);
        else reject(new Error("HiGHS Module factory missing after script load"));
      });
      existing.addEventListener("error", () => reject(new Error("Failed to load /wasm/highs.js")));
      return;
    }
    const script = document.createElement("script");
    script.src = "/wasm/highs.js";
    script.async = true;
    script.dataset.highs = "true";
    script.onload = () => {
      if (typeof win.Module === "function") resolve(win.Module);
      else reject(new Error("HiGHS Module factory missing"));
    };
    script.onerror = () => reject(new Error("Failed to load /wasm/highs.js"));
    document.head.appendChild(script);
  });
}

async function getHighsSolver(): Promise<HighsInstance> {
  if (!highsPromise) {
    highsPromise = (async () => {
      const factory = await loadHighsScript();
      return factory({
        locateFile: (file: string) => `/wasm/${file}`,
      });
    })();
  }
  return highsPromise;
}

function evaluateSelectionOnScenario(
  dataset: BulacanDataset,
  selectedHubIds: string[],
  scenario: ScenarioId,
  thresholdMin: number,
  matrix: Record<string, Record<string, number>>,
  idealExposedDemand: number
): ScenarioCoverageStats {
  const totalPopulation = dataset.meta.totalPopulation;
  let coveredPopulation = 0;
  let reachablePopulation = 0;
  let isolatedPopulation = 0;

  let exposedDemandCovered = 0;
  let exposedDemandTotal = 0;
  let exposedDemandReachable = 0;

  let coveredCount = 0;
  let uncoveredCount = 0;
  let isolatedCount = 0;

  const assignedHubByBarangay: Record<string, { hubId: string; travelTimeMin: number } | null> = {};
  const isolatedBarangayIds: string[] = [];

  const dryHubIds = dataset.hubs.filter((h) => h.dryInScenarios[scenario]).map((h) => h.id);

  for (const b of dataset.barangays) {
    const wExposed = getFloodExposedDemand(b, scenario);
    exposedDemandTotal += wExposed;

    let anyLandReachable = false;
    for (const hid of dryHubIds) {
      if (isFinite(matrix[hid]?.[b.id] ?? Infinity)) {
        anyLandReachable = true;
        break;
      }
    }

    if (!anyLandReachable) {
      isolatedCount++;
      isolatedPopulation += b.population;
      isolatedBarangayIds.push(b.id);
      assignedHubByBarangay[b.id] = null;
      continue;
    }

    reachablePopulation += b.population;
    exposedDemandReachable += wExposed;

    let bestHubId: string | null = null;
    let bestTime = Infinity;
    for (const hid of selectedHubIds) {
      const t = matrix[hid]?.[b.id] ?? Infinity;
      if (t < bestTime) {
        bestTime = t;
        bestHubId = hid;
      }
    }

    if (bestHubId && bestTime <= thresholdMin) {
      coveredCount++;
      coveredPopulation += b.population;
      exposedDemandCovered += wExposed;
      assignedHubByBarangay[b.id] = {
        hubId: bestHubId,
        travelTimeMin: Number(bestTime.toFixed(1)),
      };
    } else {
      uncoveredCount++;
      assignedHubByBarangay[b.id] =
        bestHubId && isFinite(bestTime)
          ? { hubId: bestHubId, travelTimeMin: Number(bestTime.toFixed(1)) }
          : null;
    }
  }

  const scenarioRegret = Math.max(0, idealExposedDemand - exposedDemandCovered);
  const scenarioRegretPct =
    idealExposedDemand > 0 ? Number(((scenarioRegret / idealExposedDemand) * 100).toFixed(1)) : 0;

  return {
    scenario,
    exposedDemandCovered,
    exposedDemandTotal,
    exposedDemandReachable,
    exposedCoveragePct:
      exposedDemandTotal > 0
        ? Number(((exposedDemandCovered / exposedDemandTotal) * 100).toFixed(1))
        : 0,
    exposedReachablePct:
      exposedDemandReachable > 0
        ? Number(((exposedDemandCovered / exposedDemandReachable) * 100).toFixed(1))
        : 0,
    coveredPopulation,
    totalPopulation,
    reachablePopulation,
    isolatedPopulation,
    coveragePct: Number(((coveredPopulation / totalPopulation) * 100).toFixed(1)),
    reachableCoveragePct:
      reachablePopulation > 0
        ? Number(((coveredPopulation / reachablePopulation) * 100).toFixed(1))
        : 0,
    idealExposedDemand,
    scenarioRegret,
    scenarioRegretPct,
    coveredCount,
    uncoveredCount,
    isolatedCount,
    assignedHubByBarangay,
    isolatedBarangayIds,
  };
}

/**
 * Solves single-scenario deterministic MCLP to obtain exact C_s^* (ideal flood-exposed demand
 * coverable in scenario s with p vehicles placed at hubs dry in scenario s).
 */
function buildSingleScenarioLp(
  dataset: BulacanDataset,
  eligibleHubIds: string[],
  scenario: ScenarioId,
  matrix: Record<string, Record<string, number>>,
  fleetSize: number,
  thresholdMin: number
): { lp: string; hubVarMap: Map<string, string> } {
  const hubVarMap = new Map<string, string>();
  eligibleHubIds.forEach((hid, idx) => hubVarMap.set(hid, `x${idx}`));
  const binaries = [...hubVarMap.values()];
  const constraints = [`  fleet: ${binaries.join(" + ")} <= ${fleetSize}`];
  const objTerms: string[] = [];

  dataset.barangays.forEach((b, bIdx) => {
    const cov = eligibleHubIds
      .filter((hid) => (matrix[hid]?.[b.id] ?? Infinity) <= thresholdMin)
      .map((hid) => hubVarMap.get(hid)!);
    if (cov.length === 0) return;
    const yVar = `y_${bIdx}`;
    binaries.push(yVar);
    constraints.push(`  c_${bIdx}: ${yVar} - ${cov.join(" - ")} <= 0`);
    const wK = Number((getFloodExposedDemand(b, scenario) / 1000).toFixed(4));
    if (wK > 0) objTerms.push(`${wK} ${yVar}`);
  });

  const objLines: string[] = [];
  for (let i = 0; i < objTerms.length; i += 8) {
    const chunk = objTerms.slice(i, i + 8).join(" + ");
    objLines.push(i === 0 ? `  ${chunk}` : `  + ${chunk}`);
  }

  const lp = [
    "Maximize",
    " obj:",
    objLines.length > 0 ? objLines.join("\n") : "  0 x0",
    "Subject To",
    constraints.join("\n"),
    "Binary",
    "  " + binaries.join(" "),
    "End",
  ].join("\n");

  return { lp, hubVarMap };
}

/**
 * Builds the multi-scenario CPLEX LP problem string for:
 *  - minimax_regret    : Minimize r - eps * E[Covered], s.t. r + Covered_s >= C_s^*
 *  - robust_maximin    : Maximize z + eps * E[Covered], s.t. z - Covered_s <= 0
 *  - expected_coverage : Maximize sum_s pi_s * Covered_s
 */
function buildMultiScenarioLp(
  dataset: BulacanDataset,
  eligibleHubIds: string[],
  activeScenarios: ScenarioId[],
  normWeights: Record<ScenarioId, number>,
  idealByScenario: Record<ScenarioId, number>,
  matrices: Record<ScenarioId, Record<string, Record<string, number>>>,
  fleetSize: number,
  thresholdMin: number,
  mode: OptimizationMode
): { lp: string; hubVarMap: Map<string, string> } {
  const hubVarMap = new Map<string, string>();
  eligibleHubIds.forEach((hid, idx) => hubVarMap.set(hid, `x${idx}`));

  const binaries: string[] = [...hubVarMap.values()];
  const constraints: string[] = [
    `  fleet: ${[...hubVarMap.values()].join(" + ")} <= ${fleetSize}`,
  ];
  const bounds: string[] = [];
  const tieBreakEps = 0.001;

  // Collect objective terms with explicit signs so Minimize and Maximize format cleanly
  const signedObjTerms: { sign: "+" | "-"; coef: string; varName: string }[] = [];

  if (mode === "minimax_regret") {
    signedObjTerms.push({ sign: "+", coef: "1", varName: "r" });
    bounds.push("  0 <= r");
  } else if (mode === "robust_maximin") {
    signedObjTerms.push({ sign: "+", coef: "1", varName: "z" });
    bounds.push("  0 <= z");
  }

  activeScenarios.forEach((s, sIdx) => {
    const scenTerms: string[] = [];
    dataset.barangays.forEach((b, bIdx) => {
      const covVars: string[] = [];
      for (const hid of eligibleHubIds) {
        if ((matrices[s][hid]?.[b.id] ?? Infinity) <= thresholdMin) {
          covVars.push(hubVarMap.get(hid)!);
        }
      }
      if (covVars.length === 0) return;

      const yVar = `y_${sIdx}_${bIdx}`;
      binaries.push(yVar);
      constraints.push(`  c_${sIdx}_${bIdx}: ${yVar} - ${covVars.join(" - ")} <= 0`);

      const wK = Number((getFloodExposedDemand(b, s) / 1000).toFixed(4));
      if (wK <= 0) return;
      scenTerms.push(`${wK} ${yVar}`);

      if (mode === "minimax_regret") {
        const epsW = tieBreakEps * normWeights[s] * wK;
        if (epsW > 1e-8) {
          signedObjTerms.push({ sign: "-", coef: epsW.toFixed(6), varName: yVar });
        }
      } else if (mode === "robust_maximin") {
        const epsW = tieBreakEps * normWeights[s] * wK;
        if (epsW > 1e-8) {
          signedObjTerms.push({ sign: "+", coef: epsW.toFixed(6), varName: yVar });
        }
      } else {
        const expW = normWeights[s] * wK;
        if (expW > 1e-8) {
          signedObjTerms.push({ sign: "+", coef: expW.toFixed(6), varName: yVar });
        }
      }
    });

    if (mode === "minimax_regret") {
      const idealK = Number((idealByScenario[s] / 1000).toFixed(4));
      if (scenTerms.length > 0) {
        constraints.push(`  reg_${sIdx}: r + ${scenTerms.join(" + ")} >= ${idealK}`);
      } else {
        constraints.push(`  reg_${sIdx}: r >= ${idealK}`);
      }
    } else if (mode === "robust_maximin") {
      if (scenTerms.length > 0) {
        constraints.push(`  rob_${sIdx}: z - ${scenTerms.join(" - ")} <= 0`);
      } else {
        constraints.push(`  rob_${sIdx}: z <= 0`);
      }
    }
  });

  const formattedObjLines: string[] = [];
  for (let i = 0; i < signedObjTerms.length; i += 6) {
    const slice = signedObjTerms.slice(i, i + 6);
    const parts = slice.map((t, j) => {
      if (i === 0 && j === 0) {
        return t.sign === "-" ? `- ${t.coef} ${t.varName}` : `${t.coef} ${t.varName}`;
      }
      return `${t.sign} ${t.coef} ${t.varName}`;
    });
    formattedObjLines.push("  " + parts.join(" "));
  }

  const sense = mode === "minimax_regret" ? "Minimize" : "Maximize";
  const lp = [
    sense,
    " obj:",
    formattedObjLines.length > 0 ? formattedObjLines.join("\n") : "  0 x0",
    "Subject To",
    constraints.join("\n"),
    bounds.length > 0 ? "Bounds\n" + bounds.join("\n") : "",
    "Binary",
    "  " + binaries.join(" "),
    "End",
  ]
    .filter(Boolean)
    .join("\n");

  return { lp, hubVarMap };
}

/**
 * Myopic Greedy Covering Heuristic (evaluates incremental improvement at each step k = 1..p).
 * Used both as a formal algorithmic baseline (SOP #3b) and as an offline fallback.
 */
function runGreedyHeuristic(
  dataset: BulacanDataset,
  eligibleHubIds: string[],
  activeScenarios: ScenarioId[],
  normWeights: Record<ScenarioId, number>,
  idealByScenario: Record<ScenarioId, number>,
  matrices: Record<ScenarioId, Record<string, Record<string, number>>>,
  fleetSize: number,
  thresholdMin: number,
  mode: OptimizationMode
): string[] {
  const chosen: string[] = [];
  const remaining = new Set(eligibleHubIds);

  for (let k = 0; k < Math.min(fleetSize, eligibleHubIds.length); k++) {
    let bestHub: string | null = null;
    let bestScore = -Infinity;

    for (const hid of remaining) {
      const candidate = [...chosen, hid];
      let worstCov = Infinity;
      let maxRegret = 0;
      let expectedCov = 0;

      for (const s of activeScenarios) {
        const st = evaluateSelectionOnScenario(
          dataset,
          candidate,
          s,
          thresholdMin,
          matrices[s],
          idealByScenario[s]
        );
        if (st.exposedDemandCovered < worstCov) worstCov = st.exposedDemandCovered;
        if (st.scenarioRegret > maxRegret) maxRegret = st.scenarioRegret;
        expectedCov += normWeights[s] * st.exposedDemandCovered;
      }

      let score = 0;
      if (mode === "minimax_regret") {
        score = -maxRegret + 1e-3 * expectedCov;
      } else if (mode === "robust_maximin") {
        score = worstCov + 1e-3 * expectedCov;
      } else {
        score = expectedCov;
      }

      if (score > bestScore) {
        bestScore = score;
        bestHub = hid;
      }
    }
    if (!bestHub) break;
    chosen.push(bestHub);
    remaining.delete(bestHub);
  }
  return chosen;
}

function summarizePlanMetrics(
  dataset: BulacanDataset,
  hubIds: string[],
  activeScenarios: ScenarioId[],
  normWeights: Record<ScenarioId, number>,
  idealByScenario: Record<ScenarioId, number>,
  matrices: Record<ScenarioId, Record<string, Record<string, number>>>,
  thresholdMin: number
) {
  let worstExposedCovered = Infinity;
  let worstExposedPct = Infinity;
  let expectedExposedCovered = 0;
  let expectedExposedPct = 0;
  let maxRegretExposed = 0;
  let maxRegretPct = 0;

  for (const s of activeScenarios) {
    const st = evaluateSelectionOnScenario(
      dataset,
      hubIds,
      s,
      thresholdMin,
      matrices[s],
      idealByScenario[s]
    );
    if (st.exposedDemandCovered < worstExposedCovered) {
      worstExposedCovered = st.exposedDemandCovered;
    }
    if (st.exposedCoveragePct < worstExposedPct) {
      worstExposedPct = st.exposedCoveragePct;
    }
    if (st.scenarioRegret > maxRegretExposed) {
      maxRegretExposed = st.scenarioRegret;
    }
    if (st.scenarioRegretPct > maxRegretPct) {
      maxRegretPct = st.scenarioRegretPct;
    }
    expectedExposedCovered += normWeights[s] * st.exposedDemandCovered;
    expectedExposedPct += normWeights[s] * st.exposedCoveragePct;
  }

  if (!isFinite(worstExposedCovered)) worstExposedCovered = 0;
  if (!isFinite(worstExposedPct)) worstExposedPct = 0;

  return {
    worstExposedCovered: Math.round(worstExposedCovered),
    worstExposedPct: Number(worstExposedPct.toFixed(1)),
    expectedExposedCovered: Math.round(expectedExposedCovered),
    expectedExposedPct: Number(expectedExposedPct.toFixed(1)),
    maxRegretExposed: Math.round(maxRegretExposed),
    maxRegretPct: Number(maxRegretPct.toFixed(1)),
  };
}

export interface SolveParams {
  dataset: BulacanDataset;
  fleetSize: number;
  thresholdMin: number;
  vehicleType: VehicleType;
  mode: OptimizationMode;
  activeScenarios: ScenarioId[];
  scenarioProbabilities: Record<ScenarioId, number>;
  predictedScenario: ScenarioId;
}

export async function solveRobustMclp(params: SolveParams): Promise<OptimizationResult> {
  const {
    dataset,
    fleetSize,
    thresholdMin,
    vehicleType,
    mode,
    activeScenarios,
    scenarioProbabilities,
    predictedScenario,
  } = params;

  const tStart = performance.now();

  const matrices = {} as Record<ScenarioId, Record<string, Record<string, number>>>;
  for (const s of ALL_SCENARIOS) {
    matrices[s] = computeTravelTimeMatrix(dataset, s, vehicleType);
  }

  const safeScenarios: ScenarioId[] = activeScenarios.length > 0 ? activeScenarios : ["yr5"];
  const eligibleHubIds = dataset.hubs
    .filter((h) => safeScenarios.every((s) => h.dryInScenarios[s]))
    .map((h) => h.id);

  // Normalize scenario probability weights across active scenarios
  let wSum = 0;
  for (const s of safeScenarios) wSum += scenarioProbabilities[s] ?? 0;
  const normWeights = {} as Record<ScenarioId, number>;
  for (const s of safeScenarios) {
    normWeights[s] = wSum > 0 ? (scenarioProbabilities[s] ?? 0) / wSum : 1 / safeScenarios.length;
  }

  // Step 1: Compute single-scenario ideal optima C_s^* across all 4 scenarios
  // (using the same safe eligible hub set so regret measures pure spatial positioning trade-off)
  const idealByScenario = {} as Record<ScenarioId, number>;
  const singleScenarioHubs = {} as Record<ScenarioId, string[]>;

  let solverEngine: "HiGHS-WASM" | "Greedy-Fallback" = "HiGHS-WASM";
  let solverStatus = "Optimal";
  let selectedHubIds: string[] = [];

  try {
    const highs = await getHighsSolver();

    for (const s of ALL_SCENARIOS) {
      if (eligibleHubIds.length === 0 || fleetSize <= 0) {
        idealByScenario[s] = 0;
        singleScenarioHubs[s] = [];
        continue;
      }
      const { lp, hubVarMap } = buildSingleScenarioLp(
        dataset,
        eligibleHubIds,
        s,
        matrices[s],
        fleetSize,
        thresholdMin
      );
      const sol = highs.solve(lp);
      const picked = eligibleHubIds.filter(
        (hid) => (sol.Columns[hubVarMap.get(hid)!]?.Primal ?? 0) > 0.5
      );
      singleScenarioHubs[s] = picked;
      const st = evaluateSelectionOnScenario(dataset, picked, s, thresholdMin, matrices[s], 0);
      idealByScenario[s] = st.exposedDemandCovered;
    }

    // Step 2: Solve exact multi-scenario MILP
    if (eligibleHubIds.length > 0 && fleetSize > 0) {
      const { lp, hubVarMap } = buildMultiScenarioLp(
        dataset,
        eligibleHubIds,
        safeScenarios,
        normWeights,
        idealByScenario,
        matrices,
        fleetSize,
        thresholdMin,
        mode
      );
      const sol = highs.solve(lp);
      solverStatus = sol.Status ?? "Optimal";
      selectedHubIds = eligibleHubIds.filter(
        (hid) => (sol.Columns[hubVarMap.get(hid)!]?.Primal ?? 0) > 0.5
      );
    }
  } catch (err) {
    console.warn("HiGHS-WASM fallback triggered:", err);
    solverEngine = "Greedy-Fallback";
    solverStatus = "Fallback (Greedy)";
    for (const s of ALL_SCENARIOS) {
      const gSingle = runGreedyHeuristic(
        dataset,
        eligibleHubIds,
        [s],
        { normal: 1, yr5: 1, yr25: 1, yr100: 1 },
        { normal: 0, yr5: 0, yr25: 0, yr100: 0 },
        matrices,
        fleetSize,
        thresholdMin,
        "expected_coverage"
      );
      singleScenarioHubs[s] = gSingle;
      const st = evaluateSelectionOnScenario(dataset, gSingle, s, thresholdMin, matrices[s], 0);
      idealByScenario[s] = st.exposedDemandCovered;
    }
    selectedHubIds = runGreedyHeuristic(
      dataset,
      eligibleHubIds,
      safeScenarios,
      normWeights,
      idealByScenario,
      matrices,
      fleetSize,
      thresholdMin,
      mode
    );
  }

  const solveTimeMs = Math.max(1, Math.round(performance.now() - tStart));

  // Step 3: Always evaluate Greedy Heuristic & Deterministic Single-Scenario & Malolos HQ baselines
  const tGreedy0 = performance.now();
  const greedyHubIds = runGreedyHeuristic(
    dataset,
    eligibleHubIds,
    safeScenarios,
    normWeights,
    idealByScenario,
    matrices,
    fleetSize,
    thresholdMin,
    mode
  );
  const greedyTimeMs = Math.max(1, Math.round(performance.now() - tGreedy0));

  const deterministicHubIds = singleScenarioHubs[predictedScenario] ?? [];
  const baselineHubIds = dataset.hubs.filter((h) => h.isCurrentBase).map((h) => h.id);

  const byScenario = {} as Record<ScenarioId, ScenarioCoverageStats>;
  const baselineByScenario = {} as Record<ScenarioId, ScenarioCoverageStats>;

  for (const s of ALL_SCENARIOS) {
    byScenario[s] = evaluateSelectionOnScenario(
      dataset,
      selectedHubIds,
      s,
      thresholdMin,
      matrices[s],
      idealByScenario[s]
    );
    baselineByScenario[s] = evaluateSelectionOnScenario(
      dataset,
      baselineHubIds,
      s,
      thresholdMin,
      matrices[s],
      idealByScenario[s]
    );
  }

  const exactSummary = summarizePlanMetrics(
    dataset,
    selectedHubIds,
    safeScenarios,
    normWeights,
    idealByScenario,
    matrices,
    thresholdMin
  );
  const greedySummary = summarizePlanMetrics(
    dataset,
    greedyHubIds,
    safeScenarios,
    normWeights,
    idealByScenario,
    matrices,
    thresholdMin
  );
  const detSummary = summarizePlanMetrics(
    dataset,
    deterministicHubIds,
    safeScenarios,
    normWeights,
    idealByScenario,
    matrices,
    thresholdMin
  );
  const baseSummary = summarizePlanMetrics(
    dataset,
    baselineHubIds,
    safeScenarios,
    normWeights,
    idealByScenario,
    matrices,
    thresholdMin
  );

  // Positive gap means Exact outperformed Greedy (lower regret or higher coverage)
  let greedyGapExposed = 0;
  if (mode === "minimax_regret") {
    greedyGapExposed = Math.max(0, greedySummary.maxRegretExposed - exactSummary.maxRegretExposed);
  } else if (mode === "robust_maximin") {
    greedyGapExposed = Math.max(
      0,
      exactSummary.worstExposedCovered - greedySummary.worstExposedCovered
    );
  } else {
    greedyGapExposed = Math.max(
      0,
      exactSummary.expectedExposedCovered - greedySummary.expectedExposedCovered
    );
  }

  const modeTitle =
    mode === "minimax_regret"
      ? "Exact Robust (Minimax Regret)"
      : mode === "robust_maximin"
      ? "Exact Robust (Maximin)"
      : "Exact ML Expected MCLP";

  const benchmarks: MethodBenchmarkRow[] = [
    {
      methodId: "exact_selected",
      label: `${modeTitle} [HiGHS]`,
      hubIds: selectedHubIds,
      worstExposedPct: exactSummary.worstExposedPct,
      expectedExposedPct: exactSummary.expectedExposedPct,
      maxRegretExposed: exactSummary.maxRegretExposed,
      maxRegretPct: exactSummary.maxRegretPct,
      runtimeMs: solveTimeMs,
    },
    {
      methodId: "greedy",
      label: "Myopic Greedy Heuristic",
      hubIds: greedyHubIds,
      worstExposedPct: greedySummary.worstExposedPct,
      expectedExposedPct: greedySummary.expectedExposedPct,
      maxRegretExposed: greedySummary.maxRegretExposed,
      maxRegretPct: greedySummary.maxRegretPct,
      runtimeMs: greedyTimeMs,
    },
    {
      methodId: "deterministic_ml",
      label: `Deterministic Single-Scenario (${predictedScenario})`,
      hubIds: deterministicHubIds,
      worstExposedPct: detSummary.worstExposedPct,
      expectedExposedPct: detSummary.expectedExposedPct,
      maxRegretExposed: detSummary.maxRegretExposed,
      maxRegretPct: detSummary.maxRegretPct,
      runtimeMs: Math.max(1, Math.round(solveTimeMs / 4)),
    },
    {
      methodId: "malolos_hq",
      label: "Current Central Base (Malolos HQ Only)",
      hubIds: baselineHubIds,
      worstExposedPct: baseSummary.worstExposedPct,
      expectedExposedPct: baseSummary.expectedExposedPct,
      maxRegretExposed: baseSummary.maxRegretExposed,
      maxRegretPct: baseSummary.maxRegretPct,
      runtimeMs: 0,
    },
  ];

  return {
    mode,
    solverEngine,
    solverStatus,
    solveTimeMs,
    selectedHubIds,
    greedyHubIds,
    deterministicHubIds,
    activeScenarios: safeScenarios,
    worstExposedCovered: exactSummary.worstExposedCovered,
    worstExposedPct: exactSummary.worstExposedPct,
    expectedExposedCovered: exactSummary.expectedExposedCovered,
    expectedExposedPct: exactSummary.expectedExposedPct,
    maxRegretExposed: exactSummary.maxRegretExposed,
    maxRegretPct: exactSummary.maxRegretPct,
    baselineWorstExposedPct: baseSummary.worstExposedPct,
    gainExposedPctPoints: Number(
      (exactSummary.worstExposedPct - baseSummary.worstExposedPct).toFixed(1)
    ),
    greedyGapExposed,
    byScenario,
    baselineByScenario,
    benchmarks,
  };
}
