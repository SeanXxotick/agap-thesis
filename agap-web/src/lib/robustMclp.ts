import type {
  BarangayDemand,
  BulacanDataset,
  FloodLevel,
  LpDiagnostics,
  MethodBenchmarkRow,
  OperationalMode,
  OptimizationMode,
  OptimizationResult,
  ScenarioCoverageStats,
  ScenarioId,
  TimingBreakdownMs,
  VehicleType,
} from "@/types/agap";
import { computeTravelTimeMatrix } from "./routing";

const ALL_SCENARIOS: ScenarioId[] = ["normal", "yr5", "yr25", "yr100"];
const LEXICOGRAPHIC_TOL = 1e-6;

/**
 * Scenario-dependent flood-exposure weight factor alpha(level).
 * In flood scenarios (yr5, yr25, yr100), dry barangays (level 0) carry 0.0
 * flood-rescue demand weight so scarce rescue trucks prioritize flood-affected
 * corridors rather than dry upland areas (e.g., SJDM).
 * In Phase 2, Python replaces this proxy with exact WorldPop x NOAH polygon
 * intersection counts.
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

export interface HighsColumn {
  Primal: number;
}
export interface HighsSolution {
  Status: string;
  Columns: Record<string, HighsColumn>;
}
export interface HighsInstance {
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

async function getHighsSolver(override?: HighsInstance): Promise<HighsInstance> {
  if (override) return override;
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

function roundMs(ms: number): number {
  return Number(Math.max(0, ms).toFixed(2));
}

function wrapLinearExpr(terms: string[], chunkSize = 6): string[] {
  const lines: string[] = [];
  for (let i = 0; i < terms.length; i += chunkSize) {
    const slice = terms.slice(i, i + chunkSize).join(" + ");
    lines.push(i === 0 ? `  ${slice}` : `  + ${slice}`);
  }
  return lines;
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
    idealExposedDemand > 0 ? Number(((scenarioRegret / idealExposedDemand) * 100).toFixed(2)) : 0;

  return {
    scenario,
    exposedDemandCovered,
    exposedDemandTotal,
    exposedDemandReachable,
    exposedCoveragePct:
      exposedDemandTotal > 0
        ? Number(((exposedDemandCovered / exposedDemandTotal) * 100).toFixed(2))
        : 0,
    exposedReachablePct:
      exposedDemandReachable > 0
        ? Number(((exposedDemandCovered / exposedDemandReachable) * 100).toFixed(2))
        : 0,
    coveredPopulation,
    totalPopulation,
    reachablePopulation,
    isolatedPopulation,
    coveragePct: Number(((coveredPopulation / totalPopulation) * 100).toFixed(2)),
    reachableCoveragePct:
      reachablePopulation > 0
        ? Number(((coveredPopulation / reachablePopulation) * 100).toFixed(2))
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

export interface BuiltLp {
  lp: string;
  hubVarMap: Map<string, string>;
  binaryHubVarCount: number;
  continuousCoverageVarCount: number;
  constraintCount: number;
}

/**
 * Solves single-scenario deterministic MCLP over J_dry(s) to obtain exact
 * clairvoyant optimum C_s*(J_dry(s)) or Deterministic baseline Model D.
 * Implements Theorem 2 verbatim: only hub variables x_j are Binary;
 * coverage variables y_i are continuous in [0, 1].
 */
export function buildSingleScenarioLp(
  dataset: BulacanDataset,
  dryHubIds: string[],
  scenario: ScenarioId,
  matrix: Record<string, Record<string, number>>,
  fleetSize: number,
  thresholdMin: number
): BuiltLp {
  const hubVarMap = new Map<string, string>();
  dryHubIds.forEach((hid, idx) => hubVarMap.set(hid, `x${idx}`));
  const binaryHubVars = [...hubVarMap.values()];
  const constraints = [`  fleet: ${binaryHubVars.join(" + ")} <= ${fleetSize}`];
  const bounds: string[] = [];
  const objTerms: string[] = [];
  let continuousCoverageVarCount = 0;

  dataset.barangays.forEach((b, bIdx) => {
    const cov = dryHubIds
      .filter((hid) => (matrix[hid]?.[b.id] ?? Infinity) <= thresholdMin)
      .map((hid) => hubVarMap.get(hid)!);
    if (cov.length === 0) return;

    const wK = Number((getFloodExposedDemand(b, scenario) / 1000).toFixed(4));
    if (wK <= 0) return;

    const yVar = `y_${bIdx}`;
    continuousCoverageVarCount++;
    bounds.push(`  0 <= ${yVar} <= 1`);
    constraints.push(`  c_${bIdx}: ${yVar} - ${cov.join(" - ")} <= 0`);
    objTerms.push(`${wK} ${yVar}`);
  });

  const objLines = wrapLinearExpr(objTerms, 8);
  const lp = [
    "Maximize",
    " obj:",
    objLines.length > 0 ? objLines.join("\n") : "  0 x0",
    "Subject To",
    constraints.join("\n"),
    bounds.length > 0 ? "Bounds\n" + bounds.join("\n") : "",
    "Binary",
    "  " + binaryHubVars.join(" "),
    "End",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    lp,
    hubVarMap,
    binaryHubVarCount: binaryHubVars.length,
    continuousCoverageVarCount,
    constraintCount: constraints.length,
  };
}

export interface MultiScenarioLpOptions {
  dataset: BulacanDataset;
  eligibleHubIds: string[];
  activeScenarios: ScenarioId[];
  normWeights: Record<ScenarioId, number>;
  idealByScenario: Record<ScenarioId, number>;
  totalExposedByScenario: Record<ScenarioId, number>;
  matrices: Record<ScenarioId, Record<string, Record<string, number>>>;
  fleetSize: number;
  thresholdMin: number;
  mode: OptimizationMode;
  lexicographicPass: 1 | 2;
  pass1Optimum?: number;
}

/**
 * Builds the multi-scenario CPLEX LP problem string implementing:
 *  - Theorem 2 verbatim: ONLY hub variables x_j are Binary; y_{s,i} in [0, 1].
 *  - Relative Minimax Regret (Model A):
 *      Pass 1: Minimize r, s.t. r + sum_i (w_{i,s} / C_s*) y_{s,i} >= 1
 *      Pass 2: Maximize E[C(x)], s.t. same constraints and 0 <= r <= r* + 1e-6
 *  - Relative Maximin (Model B):
 *      Pass 1: Maximize z, s.t. z - sum_i (w_{i,s} / W_s) y_{s,i} <= 0
 *      Pass 2: Maximize E[C(x)], s.t. same constraints and max(0, z* - 1e-6) <= z <= 1
 *  - Stochastic Expected Coverage (Model C):
 *      Single Pass: Maximize sum_s pi_hat_s * sum_i (w_{i,s} / 1000) y_{s,i}
 */
export function buildMultiScenarioLp(opts: MultiScenarioLpOptions): BuiltLp {
  const {
    dataset,
    eligibleHubIds,
    activeScenarios,
    normWeights,
    idealByScenario,
    totalExposedByScenario,
    matrices,
    fleetSize,
    thresholdMin,
    mode,
    lexicographicPass,
    pass1Optimum,
  } = opts;

  const hubVarMap = new Map<string, string>();
  eligibleHubIds.forEach((hid, idx) => hubVarMap.set(hid, `x${idx}`));

  const binaryHubVars = [...hubVarMap.values()];
  const constraints: string[] = [`  fleet: ${binaryHubVars.join(" + ")} <= ${fleetSize}`];
  const bounds: string[] = [];
  const objTerms: string[] = [];
  let continuousCoverageVarCount = 0;

  if (mode === "minimax_regret") {
    if (lexicographicPass === 1) {
      objTerms.push("1 r");
      bounds.push("  0 <= r <= 1");
    } else {
      const rCeiling = Math.min(1, Math.max(0, (pass1Optimum ?? 1) + LEXICOGRAPHIC_TOL));
      bounds.push(`  0 <= r <= ${rCeiling.toFixed(8)}`);
    }
  } else if (mode === "robust_maximin") {
    if (lexicographicPass === 1) {
      objTerms.push("1 z");
      bounds.push("  0 <= z <= 1");
    } else {
      const zFloor = Math.max(0, Math.min(1, (pass1Optimum ?? 0) - LEXICOGRAPHIC_TOL));
      bounds.push(`  ${zFloor.toFixed(8)} <= z <= 1`);
    }
  }

  activeScenarios.forEach((s, sIdx) => {
    const relTerms: string[] = [];
    const idealS = idealByScenario[s] ?? 0;
    const totalS = totalExposedByScenario[s] ?? 0;

    dataset.barangays.forEach((b, bIdx) => {
      const covVars: string[] = [];
      for (const hid of eligibleHubIds) {
        if ((matrices[s][hid]?.[b.id] ?? Infinity) <= thresholdMin) {
          covVars.push(hubVarMap.get(hid)!);
        }
      }
      if (covVars.length === 0) return;

      const wRaw = getFloodExposedDemand(b, s);
      if (wRaw <= 0) return;

      const yVar = `y_${sIdx}_${bIdx}`;
      continuousCoverageVarCount++;
      bounds.push(`  0 <= ${yVar} <= 1`);
      constraints.push(`  c_${sIdx}_${bIdx}: ${yVar} - ${covVars.join(" - ")} <= 0`);

      if (mode === "minimax_regret" && idealS > 0) {
        const relCoef = wRaw / idealS;
        if (relCoef > 1e-10) {
          relTerms.push(`${relCoef.toFixed(8)} ${yVar}`);
        }
      } else if (mode === "robust_maximin" && totalS > 0) {
        const relCoef = wRaw / totalS;
        if (relCoef > 1e-10) {
          relTerms.push(`${relCoef.toFixed(8)} ${yVar}`);
        }
      }

      if (mode === "expected_coverage" || lexicographicPass === 2) {
        const expW = normWeights[s] * (wRaw / 1000);
        if (expW > 1e-10) {
          objTerms.push(`${expW.toFixed(6)} ${yVar}`);
        }
      }
    });

    if (mode === "minimax_regret" && idealS > 0) {
      if (relTerms.length > 0) {
        constraints.push(`  reg_${sIdx}: r + ${relTerms.join(" + ")} >= 1`);
      } else {
        constraints.push(`  reg_${sIdx}: r >= 1`);
      }
    } else if (mode === "robust_maximin" && totalS > 0) {
      if (relTerms.length > 0) {
        constraints.push(`  rob_${sIdx}: z - ${relTerms.join(" - ")} <= 0`);
      } else {
        constraints.push(`  rob_${sIdx}: z <= 0`);
      }
    }
  });

  const sense = mode === "minimax_regret" && lexicographicPass === 1 ? "Minimize" : "Maximize";
  const objLines = wrapLinearExpr(objTerms, 6);

  const lp = [
    sense,
    " obj:",
    objLines.length > 0 ? objLines.join("\n") : "  0 x0",
    "Subject To",
    constraints.join("\n"),
    bounds.length > 0 ? "Bounds\n" + bounds.join("\n") : "",
    "Binary",
    "  " + binaryHubVars.join(" "),
    "End",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    lp,
    hubVarMap,
    binaryHubVarCount: binaryHubVars.length,
    continuousCoverageVarCount,
    constraintCount: constraints.length,
  };
}

/**
 * Myopic Greedy Covering Heuristic (evaluates incremental improvement at each step k = 1..p)
 * using the exact same normalized primary criterion + lexicographic expected-coverage
 * tie-break as the exact MILP formulations.
 */
function runGreedyHeuristic(
  dataset: BulacanDataset,
  eligibleHubIds: string[],
  activeScenarios: ScenarioId[],
  normWeights: Record<ScenarioId, number>,
  idealByScenario: Record<ScenarioId, number>,
  totalExposedByScenario: Record<ScenarioId, number>,
  matrices: Record<ScenarioId, Record<string, Record<string, number>>>,
  fleetSize: number,
  thresholdMin: number,
  mode: OptimizationMode
): string[] {
  const chosen: string[] = [];
  const remaining = new Set(eligibleHubIds);

  for (let k = 0; k < Math.min(fleetSize, eligibleHubIds.length); k++) {
    let bestHub: string | null = null;
    let bestPrimary = -Infinity;
    let bestSecondary = -Infinity;

    for (const hid of remaining) {
      const candidate = [...chosen, hid];
      let worstRelCov = Infinity;
      let maxRelRegret = 0;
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
        const totalS = totalExposedByScenario[s] ?? 0;
        const idealS = idealByScenario[s] ?? 0;
        const relCov = totalS > 0 ? st.exposedDemandCovered / totalS : 0;
        const relRegret = idealS > 0 ? Math.max(0, (idealS - st.exposedDemandCovered) / idealS) : 0;

        if (relCov < worstRelCov) worstRelCov = relCov;
        if (relRegret > maxRelRegret) maxRelRegret = relRegret;
        expectedCov += normWeights[s] * st.exposedDemandCovered;
      }

      if (!isFinite(worstRelCov)) worstRelCov = 0;

      let primary = 0;
      let secondary = expectedCov;
      if (mode === "minimax_regret") {
        primary = -maxRelRegret;
      } else if (mode === "robust_maximin") {
        primary = worstRelCov;
      } else {
        primary = expectedCov;
        secondary = -maxRelRegret;
      }

      const strictlyBetterPrimary = primary > bestPrimary + 1e-9;
      const tiedPrimaryBetterSecondary =
        Math.abs(primary - bestPrimary) <= 1e-9 && secondary > bestSecondary;

      if (bestHub === null || strictlyBetterPrimary || tiedPrimaryBetterSecondary) {
        bestPrimary = primary;
        bestSecondary = secondary;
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
    worstExposedPct: Number(worstExposedPct.toFixed(2)),
    expectedExposedCovered: Math.round(expectedExposedCovered),
    expectedExposedPct: Number(expectedExposedPct.toFixed(2)),
    maxRegretExposed: Math.round(maxRegretExposed),
    maxRegretPct: Number(maxRegretPct.toFixed(2)),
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
  operationalMode?: OperationalMode;
  highsInstance?: HighsInstance;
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
    operationalMode: requestedOpMode,
    highsInstance,
  } = params;

  // Stage 0: Precompute travel-time matrices (independently timed)
  const tMat0 = performance.now();
  const matrices = {} as Record<ScenarioId, Record<string, Record<string, number>>>;
  const dryHubsByScenario = {} as Record<ScenarioId, string[]>;
  const totalExposedByScenario = {} as Record<ScenarioId, number>;

  for (const s of ALL_SCENARIOS) {
    matrices[s] = computeTravelTimeMatrix(dataset, s, vehicleType);
    dryHubsByScenario[s] = dataset.hubs
      .filter((h) => h.dryInScenarios[s])
      .map((h) => h.id);
    totalExposedByScenario[s] = dataset.barangays.reduce(
      (acc, b) => acc + getFloodExposedDemand(b, s),
      0
    );
  }
  const matrixPrepMs = roundMs(performance.now() - tMat0);

  // Enforce flood-only active scenario guardrail (LR-001):
  // Never mix dry-day raw population (3.7M) with flood-exposed demand inside robust MCLP.
  const activeFloodScenarios: ScenarioId[] = activeScenarios.filter((s) => s !== "normal");
  const operationalMode: OperationalMode =
    requestedOpMode === "normal_hq" || activeFloodScenarios.length === 0
      ? "normal_hq"
      : "pre_position";

  const baselineHubIds = dataset.hubs.filter((h) => h.isCurrentBase).map((h) => h.id);

  // Warm-load HiGHS WASM BEFORE solver timers start (excludes one-time module fetch/init)
  let highs: HighsInstance | null = null;
  let solverEngine: "HiGHS-WASM" | "Greedy-Fallback" = "HiGHS-WASM";
  try {
    highs = await getHighsSolver(highsInstance);
  } catch (err) {
    console.warn("HiGHS-WASM unavailable, using Greedy fallback:", err);
    solverEngine = "Greedy-Fallback";
  }

  // Compute clairvoyant single-scenario ideals C_s*(J_dry(s)) over J_dry(s) (LR-003).
  // Only active scenarios in S are charged to stage1IdealMs (LR-004).
  const idealByScenario = {} as Record<ScenarioId, number>;
  let stage1IdealMs = 0;

  const solveSingleIdeal = (s: ScenarioId): { hubs: string[]; covered: number } => {
    const dryIds = dryHubsByScenario[s];
    if (dryIds.length === 0 || fleetSize <= 0) {
      return { hubs: [], covered: 0 };
    }
    if (highs) {
      const built = buildSingleScenarioLp(
        dataset,
        dryIds,
        s,
        matrices[s],
        fleetSize,
        thresholdMin
      );
      const sol = highs.solve(built.lp);
      const picked = dryIds.filter(
        (hid) => (sol.Columns[built.hubVarMap.get(hid)!]?.Primal ?? 0) > 0.5
      );
      const st = evaluateSelectionOnScenario(dataset, picked, s, thresholdMin, matrices[s], 0);
      return { hubs: picked, covered: st.exposedDemandCovered };
    }
    const gSingle = runGreedyHeuristic(
      dataset,
      dryIds,
      [s],
      { normal: 1, yr5: 1, yr25: 1, yr100: 1 },
      { normal: 0, yr5: 0, yr25: 0, yr100: 0 },
      totalExposedByScenario,
      matrices,
      fleetSize,
      thresholdMin,
      "expected_coverage"
    );
    const st = evaluateSelectionOnScenario(dataset, gSingle, s, thresholdMin, matrices[s], 0);
    return { hubs: gSingle, covered: st.exposedDemandCovered };
  };

  for (const s of ALL_SCENARIOS) {
    const isActiveFlood = activeFloodScenarios.includes(s);
    const t0 = performance.now();
    const res = solveSingleIdeal(s);
    const elapsed = performance.now() - t0;
    idealByScenario[s] = res.covered;
    if (operationalMode === "pre_position" && isActiveFlood) {
      stage1IdealMs += elapsed;
    }
  }
  stage1IdealMs = roundMs(stage1IdealMs);

  // Operational Mode 1: Normal / Fair Weather -> Remain at Malolos HQ (LR-001)
  if (operationalMode === "normal_hq") {
    const normalScenarios: ScenarioId[] = ["normal"];
    const normalWeights: Record<ScenarioId, number> = {
      normal: 1,
      yr5: 0,
      yr25: 0,
      yr100: 0,
    };
    const byScenario = {} as Record<ScenarioId, ScenarioCoverageStats>;
    const baselineByScenario = {} as Record<ScenarioId, ScenarioCoverageStats>;

    for (const s of ALL_SCENARIOS) {
      const stats = evaluateSelectionOnScenario(
        dataset,
        baselineHubIds,
        s,
        thresholdMin,
        matrices[s],
        idealByScenario[s]
      );
      byScenario[s] = stats;
      baselineByScenario[s] = stats;
    }

    const baseSummary = summarizePlanMetrics(
      dataset,
      baselineHubIds,
      normalScenarios,
      normalWeights,
      idealByScenario,
      matrices,
      thresholdMin
    );

    return {
      mode,
      operationalMode: "normal_hq",
      operationalAdvisory:
        "Remain at Normal / HQ Operations: Combined flood probability is below the alpha-reliable mobilization threshold (P(flood) <= 15%). Fleet stays at Malolos PDRRMO HQ.",
      solverEngine,
      solverStatus: "Standby (Normal/HQ)",
      solveTimeMs: 0,
      timingBreakdown: {
        matrixPrepMs,
        stage1IdealMs: 0,
        stage2Pass1Ms: 0,
        stage2Pass2Ms: 0,
        stage2TotalMs: 0,
        deterministicMs: 0,
        greedyMs: 0,
      },
      lpDiagnostics: {
        binaryHubVarCount: 0,
        continuousCoverageVarCount: 0,
        constraintCount: 0,
        lexicographicPass1Optimum: null,
      },
      selectedHubIds: baselineHubIds,
      greedyHubIds: baselineHubIds,
      deterministicHubIds: baselineHubIds,
      deterministicScenario: "normal",
      activeScenarios: ["normal"],
      worstExposedCovered: baseSummary.worstExposedCovered,
      worstExposedPct: baseSummary.worstExposedPct,
      expectedExposedCovered: baseSummary.expectedExposedCovered,
      expectedExposedPct: baseSummary.expectedExposedPct,
      maxRegretExposed: baseSummary.maxRegretExposed,
      maxRegretPct: baseSummary.maxRegretPct,
      baselineWorstExposedPct: baseSummary.worstExposedPct,
      gainExposedPctPoints: 0,
      greedyGapExposed: 0,
      byScenario,
      baselineByScenario,
      benchmarks: [
        {
          methodId: "malolos_hq",
          label: "Remain at Normal / HQ Operations (Malolos HQ)",
          hubIds: baselineHubIds,
          worstExposedPct: baseSummary.worstExposedPct,
          expectedExposedPct: baseSummary.expectedExposedPct,
          maxRegretExposed: baseSummary.maxRegretExposed,
          maxRegretPct: baseSummary.maxRegretPct,
          runtimeMs: 0,
        },
      ],
    };
  }

  // Operational Mode 2: Active Flood Pre-Positioning over S subset of {yr5, yr25, yr100}
  const eligibleHubIds = dataset.hubs
    .filter((h) => activeFloodScenarios.every((s) => h.dryInScenarios[s]))
    .map((h) => h.id);

  // Normalize ML probability weights across trained flood scenarios in S.
  // yr100 carries ML probability 0 (hard stress constraint without distorting ML weights).
  let wSum = 0;
  for (const s of activeFloodScenarios) wSum += scenarioProbabilities[s] ?? 0;
  const normWeights = {} as Record<ScenarioId, number>;
  for (const s of ALL_SCENARIOS) normWeights[s] = 0;
  for (const s of activeFloodScenarios) {
    normWeights[s] =
      wSum > 0 ? (scenarioProbabilities[s] ?? 0) / wSum : 1 / activeFloodScenarios.length;
  }

  // Stage 2: Exact Multi-Scenario MILP with 2-Step Lexicographic Solve (LR-002 & LR-005)
  let solverStatus = "Optimal";
  let selectedHubIds: string[] = [];
  let stage2Pass1Ms = 0;
  let stage2Pass2Ms = 0;
  let lpDiagnostics: LpDiagnostics = {
    binaryHubVarCount: eligibleHubIds.length,
    continuousCoverageVarCount: 0,
    constraintCount: 0,
    lexicographicPass1Optimum: null,
  };

  if (highs && eligibleHubIds.length > 0 && fleetSize > 0) {
    try {
      const tP1 = performance.now();
      const pass1Lp = buildMultiScenarioLp({
        dataset,
        eligibleHubIds,
        activeScenarios: activeFloodScenarios,
        normWeights,
        idealByScenario,
        totalExposedByScenario,
        matrices,
        fleetSize,
        thresholdMin,
        mode,
        lexicographicPass: 1,
      });
      const sol1 = highs.solve(pass1Lp.lp);
      stage2Pass1Ms = roundMs(performance.now() - tP1);

      solverStatus = sol1.Status ?? "Optimal";
      const pass1Hubs = eligibleHubIds.filter(
        (hid) => (sol1.Columns[pass1Lp.hubVarMap.get(hid)!]?.Primal ?? 0) > 0.5
      );
      selectedHubIds = pass1Hubs;

      lpDiagnostics = {
        binaryHubVarCount: pass1Lp.binaryHubVarCount,
        continuousCoverageVarCount: pass1Lp.continuousCoverageVarCount,
        constraintCount: pass1Lp.constraintCount,
        lexicographicPass1Optimum: null,
      };

      if (mode === "minimax_regret" || mode === "robust_maximin") {
        const epigraphVar = mode === "minimax_regret" ? "r" : "z";
        const pass1Opt = sol1.Columns[epigraphVar]?.Primal ?? (mode === "minimax_regret" ? 1 : 0);
        lpDiagnostics.lexicographicPass1Optimum = Number(pass1Opt.toFixed(8));

        const tP2 = performance.now();
        const pass2Lp = buildMultiScenarioLp({
          dataset,
          eligibleHubIds,
          activeScenarios: activeFloodScenarios,
          normWeights,
          idealByScenario,
          totalExposedByScenario,
          matrices,
          fleetSize,
          thresholdMin,
          mode,
          lexicographicPass: 2,
          pass1Optimum: pass1Opt,
        });
        const sol2 = highs.solve(pass2Lp.lp);
        stage2Pass2Ms = roundMs(performance.now() - tP2);

        if (sol2.Status === "Optimal") {
          const pass2Hubs = eligibleHubIds.filter(
            (hid) => (sol2.Columns[pass2Lp.hubVarMap.get(hid)!]?.Primal ?? 0) > 0.5
          );
          if (pass2Hubs.length > 0) {
            selectedHubIds = pass2Hubs;
          }
        }
      }
    } catch (err) {
      console.warn("HiGHS-WASM solve failed, using Greedy fallback:", err);
      solverEngine = "Greedy-Fallback";
      solverStatus = "Fallback (Greedy)";
      selectedHubIds = runGreedyHeuristic(
        dataset,
        eligibleHubIds,
        activeFloodScenarios,
        normWeights,
        idealByScenario,
        totalExposedByScenario,
        matrices,
        fleetSize,
        thresholdMin,
        mode
      );
    }
  } else if (eligibleHubIds.length > 0 && fleetSize > 0) {
    solverEngine = "Greedy-Fallback";
    solverStatus = "Fallback (Greedy)";
    selectedHubIds = runGreedyHeuristic(
      dataset,
      eligibleHubIds,
      activeFloodScenarios,
      normWeights,
      idealByScenario,
      totalExposedByScenario,
      matrices,
      fleetSize,
      thresholdMin,
      mode
    );
  }

  const stage2TotalMs = roundMs(stage2Pass1Ms + stage2Pass2Ms);
  const exactBenchRuntimeMs =
    mode === "minimax_regret" ? roundMs(stage1IdealMs + stage2TotalMs) : stage2TotalMs;

  // Stage 3: Standalone Timed Deterministic MCLP Baseline over J_dry(s*) (LR-003 & LR-004)
  let deterministicScenario: ScenarioId = activeFloodScenarios[0];
  if (predictedScenario !== "normal" && activeFloodScenarios.includes(predictedScenario)) {
    deterministicScenario = predictedScenario;
  } else {
    let bestP = -1;
    for (const s of activeFloodScenarios) {
      const p = scenarioProbabilities[s] ?? 0;
      if (p > bestP) {
        bestP = p;
        deterministicScenario = s;
      }
    }
  }

  const tDet0 = performance.now();
  const detDryHubIds = dryHubsByScenario[deterministicScenario];
  let deterministicHubIds: string[] = [];
  if (detDryHubIds.length > 0 && fleetSize > 0) {
    if (highs) {
      const detLp = buildSingleScenarioLp(
        dataset,
        detDryHubIds,
        deterministicScenario,
        matrices[deterministicScenario],
        fleetSize,
        thresholdMin
      );
      const detSol = highs.solve(detLp.lp);
      deterministicHubIds = detDryHubIds.filter(
        (hid) => (detSol.Columns[detLp.hubVarMap.get(hid)!]?.Primal ?? 0) > 0.5
      );
    } else {
      deterministicHubIds = runGreedyHeuristic(
        dataset,
        detDryHubIds,
        [deterministicScenario],
        { normal: 1, yr5: 1, yr25: 1, yr100: 1 },
        { normal: 0, yr5: 0, yr25: 0, yr100: 0 },
        totalExposedByScenario,
        matrices,
        fleetSize,
        thresholdMin,
        "expected_coverage"
      );
    }
  }
  const deterministicMs = roundMs(performance.now() - tDet0);

  // Stage 4: Independently Timed Myopic Greedy Heuristic on Identical Matrices (LR-004)
  const tGreedy0 = performance.now();
  const greedyHubIds = runGreedyHeuristic(
    dataset,
    eligibleHubIds,
    activeFloodScenarios,
    normWeights,
    idealByScenario,
    totalExposedByScenario,
    matrices,
    fleetSize,
    thresholdMin,
    mode
  );
  const greedyMs = roundMs(performance.now() - tGreedy0);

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
    activeFloodScenarios,
    normWeights,
    idealByScenario,
    matrices,
    thresholdMin
  );
  const greedySummary = summarizePlanMetrics(
    dataset,
    greedyHubIds,
    activeFloodScenarios,
    normWeights,
    idealByScenario,
    matrices,
    thresholdMin
  );
  const detSummary = summarizePlanMetrics(
    dataset,
    deterministicHubIds,
    activeFloodScenarios,
    normWeights,
    idealByScenario,
    matrices,
    thresholdMin
  );
  const baseSummary = summarizePlanMetrics(
    dataset,
    baselineHubIds,
    activeFloodScenarios,
    normWeights,
    idealByScenario,
    matrices,
    thresholdMin
  );

  let greedyGapExposed = 0;
  if (mode === "minimax_regret") {
    greedyGapExposed = Number(
      Math.max(0, greedySummary.maxRegretPct - exactSummary.maxRegretPct).toFixed(2)
    );
  } else if (mode === "robust_maximin") {
    greedyGapExposed = Number(
      Math.max(0, exactSummary.worstExposedPct - greedySummary.worstExposedPct).toFixed(2)
    );
  } else {
    greedyGapExposed = Math.max(
      0,
      exactSummary.expectedExposedCovered - greedySummary.expectedExposedCovered
    );
  }

  const modeTitle =
    mode === "minimax_regret"
      ? "Exact Relative Minimax Regret"
      : mode === "robust_maximin"
      ? "Exact Relative Maximin"
      : "Exact ML Expected MCLP";

  const timingBreakdown: TimingBreakdownMs = {
    matrixPrepMs,
    stage1IdealMs,
    stage2Pass1Ms,
    stage2Pass2Ms,
    stage2TotalMs,
    deterministicMs,
    greedyMs,
  };

  const benchmarks: MethodBenchmarkRow[] = [
    {
      methodId: "exact_selected",
      label: `${modeTitle} [HiGHS Lexicographic]`,
      hubIds: selectedHubIds,
      worstExposedPct: exactSummary.worstExposedPct,
      expectedExposedPct: exactSummary.expectedExposedPct,
      maxRegretExposed: exactSummary.maxRegretExposed,
      maxRegretPct: exactSummary.maxRegretPct,
      runtimeMs: exactBenchRuntimeMs,
    },
    {
      methodId: "greedy",
      label: "Myopic Greedy Heuristic",
      hubIds: greedyHubIds,
      worstExposedPct: greedySummary.worstExposedPct,
      expectedExposedPct: greedySummary.expectedExposedPct,
      maxRegretExposed: greedySummary.maxRegretExposed,
      maxRegretPct: greedySummary.maxRegretPct,
      runtimeMs: greedyMs,
    },
    {
      methodId: "deterministic_ml",
      label: `Deterministic MCLP (${deterministicScenario}, J_dry)`,
      hubIds: deterministicHubIds,
      worstExposedPct: detSummary.worstExposedPct,
      expectedExposedPct: detSummary.expectedExposedPct,
      maxRegretExposed: detSummary.maxRegretExposed,
      maxRegretPct: detSummary.maxRegretPct,
      runtimeMs: deterministicMs,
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
    operationalMode: "pre_position",
    operationalAdvisory: `Pre-Positioning Active over {${activeFloodScenarios.join(", ")}} (${selectedHubIds.length} hubs dry across all active flood scenarios).`,
    solverEngine,
    solverStatus,
    solveTimeMs: exactBenchRuntimeMs,
    timingBreakdown,
    lpDiagnostics,
    selectedHubIds,
    greedyHubIds,
    deterministicHubIds,
    deterministicScenario,
    activeScenarios: activeFloodScenarios,
    worstExposedCovered: exactSummary.worstExposedCovered,
    worstExposedPct: exactSummary.worstExposedPct,
    expectedExposedCovered: exactSummary.expectedExposedCovered,
    expectedExposedPct: exactSummary.expectedExposedPct,
    maxRegretExposed: exactSummary.maxRegretExposed,
    maxRegretPct: exactSummary.maxRegretPct,
    baselineWorstExposedPct: baseSummary.worstExposedPct,
    gainExposedPctPoints: Number(
      (exactSummary.worstExposedPct - baseSummary.worstExposedPct).toFixed(2)
    ),
    greedyGapExposed,
    byScenario,
    baselineByScenario,
    benchmarks,
  };
}
