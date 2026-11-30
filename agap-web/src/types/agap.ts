export type ScenarioId = "normal" | "yr5" | "yr25" | "yr100";
export type VehicleType = "ambulance" | "rescue_truck";
export type OptimizationMode = "minimax_regret" | "robust_maximin" | "expected_coverage";
export type FloodLevel = 0 | 1 | 2 | 3; // 0=Dry, 1=Low (<0.5m), 2=Medium (0.5-1.5m), 3=High (>1.5m)

export interface StagingHub {
  id: string;
  name: string;
  lgu: string;
  zone: "coastal_lowland" | "urban_south" | "central_plains" | "upland_east";
  lat: number;
  lng: number;
  isCurrentBase: boolean;
  dryInScenarios: Record<ScenarioId, boolean>;
  nodeId: string;
}

export interface BarangayDemand {
  id: string;
  name: string;
  lgu: string;
  zone: "coastal_lowland" | "urban_south" | "central_plains" | "upland_east";
  lat: number;
  lng: number;
  population: number;
  nodeId: string;
  floodLevel: Record<ScenarioId, FloodLevel>;
}

export interface RoadNode {
  id: string;
  lat: number;
  lng: number;
  label?: string;
}

export interface RoadEdge {
  id: string;
  from: string;
  to: string;
  name: string;
  lengthKm: number;
  baseSpeedKmh: number;
  isBridgeOrElevated: boolean;
  floodLevel: Record<ScenarioId, FloodLevel>;
}

export interface FloodZonePolygon {
  id: string;
  name: string;
  scenario: Exclude<ScenarioId, "normal">;
  level: Exclude<FloodLevel, 0>;
  coordinates: [number, number][];
}

export interface MlModelWeights {
  featureNames: string[];
  classes: ["normal", "yr5", "yr25"];
  means: number[];
  stds: number[];
  coef: number[][];
  intercept: number[];
  note: string;
}

export interface BulacanDataset {
  meta: {
    version: string;
    isPrototype: boolean;
    province: string;
    totalPopulation: number;
    generatedAt: string;
    note: string;
  };
  hubs: StagingHub[];
  barangays: BarangayDemand[];
  roadNodes: RoadNode[];
  roadEdges: RoadEdge[];
  floodZones: FloodZonePolygon[];
  mlModel: MlModelWeights;
}

export interface RainfallInput {
  west24h: number;
  south24h: number;
  north24h: number;
  province72h: number;
}

export type OperationalMode = "normal_hq" | "pre_position";

export interface AlphaReliableSelection {
  alpha: number;
  rawAlphaSet: ("normal" | "yr5" | "yr25")[];
  activeFloodScenarios: ScenarioId[];
  operationalMode: OperationalMode;
  combinedFloodProb: number;
  modalFloodScenario: ScenarioId;
  scenarioProbabilities: Record<ScenarioId, number>;
}

export interface MlPredictionResult {
  predictedScenario: "normal" | "yr5" | "yr25";
  probabilities: Record<"normal" | "yr5" | "yr25", number>;
  pagasaBaseline: {
    warning: "None" | "Yellow" | "Orange" | "Red";
    mappedScenario: "normal" | "yr5" | "yr25";
    peak24hMm: number;
    ruleLabel: string;
  };
}

export interface RouteResult {
  reachable: boolean;
  travelTimeMin: number;
  distanceKm: number;
  nodeIds: string[];
  coordinates: [number, number][];
  edgeNames: string[];
  passesShallowFlood: boolean;
}

export interface ScenarioCoverageStats {
  scenario: ScenarioId;
  // Flood-exposed demand metrics (primary OR objective weight w_{i,s})
  exposedDemandCovered: number;
  exposedDemandTotal: number;
  exposedDemandReachable: number;
  exposedCoveragePct: number;
  exposedReachablePct: number;
  // Raw resident population metrics (for intuitive reporting)
  coveredPopulation: number;
  totalPopulation: number;
  reachablePopulation: number;
  isolatedPopulation: number;
  coveragePct: number;
  reachableCoveragePct: number;
  // Scenario ideal optimum & regret (in exposed demand units)
  idealExposedDemand: number;
  scenarioRegret: number;
  scenarioRegretPct: number;
  // Counts
  coveredCount: number;
  uncoveredCount: number;
  isolatedCount: number;
  assignedHubByBarangay: Record<string, { hubId: string; travelTimeMin: number } | null>;
  isolatedBarangayIds: string[];
}

export interface MethodBenchmarkRow {
  methodId: "exact_selected" | "greedy" | "deterministic_ml" | "malolos_hq";
  label: string;
  hubIds: string[];
  worstExposedPct: number;
  expectedExposedPct: number;
  maxRegretExposed: number;
  maxRegretPct: number;
  runtimeMs: number;
}

export interface TimingBreakdownMs {
  matrixPrepMs: number;
  stage1IdealMs: number;
  stage2Pass1Ms: number;
  stage2Pass2Ms: number;
  stage2TotalMs: number;
  deterministicMs: number;
  greedyMs: number;
}

export interface LpDiagnostics {
  binaryHubVarCount: number;
  continuousCoverageVarCount: number;
  constraintCount: number;
  lexicographicPass1Optimum: number | null;
}

export interface OptimizationResult {
  mode: OptimizationMode;
  operationalMode: OperationalMode;
  operationalAdvisory: string;
  solverEngine: "HiGHS-WASM" | "Greedy-Fallback";
  solverStatus: string;
  solveTimeMs: number;
  timingBreakdown: TimingBreakdownMs;
  lpDiagnostics: LpDiagnostics;
  selectedHubIds: string[];
  greedyHubIds: string[];
  deterministicHubIds: string[];
  deterministicScenario: ScenarioId;
  activeScenarios: ScenarioId[];
  // Primary flood-exposed metrics across active scenarios
  worstExposedCovered: number;
  worstExposedPct: number;
  expectedExposedCovered: number;
  expectedExposedPct: number;
  maxRegretExposed: number;
  maxRegretPct: number;
  baselineWorstExposedPct: number;
  gainExposedPctPoints: number;
  greedyGapExposed: number; // Exact improvement over Greedy in primary objective units (pct points for relative modes, exposed pop for expected mode)
  // Per-scenario detailed breakdown
  byScenario: Record<ScenarioId, ScenarioCoverageStats>;
  baselineByScenario: Record<ScenarioId, ScenarioCoverageStats>;
  benchmarks: MethodBenchmarkRow[];
}
