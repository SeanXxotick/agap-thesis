"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type {
  BulacanDataset,
  OptimizationMode,
  OptimizationResult,
  RainfallInput,
  ScenarioId,
  VehicleType,
} from "@/types/agap";
import {
  ALPHA_RELIABLE_TARGET,
  buildAlphaReliableUncertaintySet,
  predictFloodScenario,
  STORM_PRESETS,
} from "@/lib/mlPredictor";
import { getFloodExposedDemand, solveRobustMclp } from "@/lib/robustMclp";
import { findShortestRoute } from "@/lib/routing";

const BulacanMap = dynamic(() => import("./BulacanMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-slate-100 text-xs text-slate-500">
      Initializing Bulacan GIS canvas...
    </div>
  ),
});

const SCENARIO_LABELS: Record<ScenarioId, { label: string; short: string }> = {
  normal: { label: "Normal (Dry)", short: "Dry" },
  yr5: { label: "5-Year Return Period", short: "5-Yr" },
  yr25: { label: "25-Year Return Period", short: "25-Yr" },
  yr100: { label: "100-Year Return Period", short: "100-Yr" },
};

interface AgapDashboardProps {
  dataset: BulacanDataset;
}

export default function AgapDashboard({ dataset }: AgapDashboardProps) {
  // Hydromet / ML state
  const [activePresetId, setActivePresetId] = useState<string>("habagat");
  const [rainfall, setRainfall] = useState<RainfallInput>(STORM_PRESETS[1].rainfall);
  const [include100yrStress, setInclude100yrStress] = useState<boolean>(false);

  // Optimization state (default: Minimax Regret!)
  const [fleetSize, setFleetSize] = useState<number>(6);
  const [thresholdMin, setThresholdMin] = useState<number>(20);
  const [vehicleType, setVehicleType] = useState<VehicleType>("rescue_truck");
  const [optMode, setOptMode] = useState<OptimizationMode>("minimax_regret");

  // GIS & table state
  const [viewScenario, setViewScenario] = useState<ScenarioId>("yr5");
  const [showFloodZones, setShowFloodZones] = useState<boolean>(true);
  const [showRoads, setShowRoads] = useState<boolean>(true);
  const [selectedBarangayId, setSelectedBarangayId] = useState<string | null>("b_cal_1");
  const [bottomTab, setBottomTab] = useState<"staging" | "benchmarks" | "scenarios">("staging");
  const [isOnline, setIsOnline] = useState<boolean>(true);

  // Solver output
  const [optResult, setOptResult] = useState<OptimizationResult | null>(null);
  const [solving, setSolving] = useState<boolean>(true);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener("online", onUp);
    window.addEventListener("offline", onDown);
    return () => {
      window.removeEventListener("online", onUp);
      window.removeEventListener("offline", onDown);
    };
  }, []);

  const mlPrediction = useMemo(
    () => predictFloodScenario(rainfall, dataset.mlModel),
    [rainfall, dataset.mlModel]
  );

  const alphaSelection = useMemo(
    () =>
      buildAlphaReliableUncertaintySet(
        mlPrediction,
        include100yrStress,
        ALPHA_RELIABLE_TARGET
      ),
    [mlPrediction, include100yrStress]
  );

  const {
    activeFloodScenarios: activeScenarios,
    scenarioProbabilities,
    operationalMode,
    modalFloodScenario,
  } = alphaSelection;

  useEffect(() => {
    let cancelled = false;
    setSolving(true);

    solveRobustMclp({
      dataset,
      fleetSize,
      thresholdMin,
      vehicleType,
      mode: optMode,
      activeScenarios,
      scenarioProbabilities,
      predictedScenario: modalFloodScenario,
      operationalMode,
    }).then((res) => {
      if (!cancelled) {
        setOptResult(res);
        setSolving(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    dataset,
    fleetSize,
    thresholdMin,
    vehicleType,
    optMode,
    activeScenarios,
    scenarioProbabilities,
    modalFloodScenario,
    operationalMode,
  ]);

  const selectedBarangay = useMemo(
    () => dataset.barangays.find((b) => b.id === selectedBarangayId) ?? null,
    [dataset.barangays, selectedBarangayId]
  );

  const activeRoute = useMemo(() => {
    if (!optResult || !selectedBarangay) return null;
    const assignment = optResult.byScenario[viewScenario].assignedHubByBarangay[selectedBarangay.id];
    if (!assignment) return null;
    return findShortestRoute(
      dataset,
      assignment.hubId,
      selectedBarangay.id,
      viewScenario,
      vehicleType
    );
  }, [optResult, selectedBarangay, viewScenario, vehicleType, dataset]);

  const applyPreset = (presetId: string) => {
    const preset = STORM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(presetId);
    setRainfall(preset.rainfall);
    setInclude100yrStress(preset.include100yrStress);
    if (preset.include100yrStress) setViewScenario("yr100");
    else if (presetId === "typhoon") setViewScenario("yr25");
    else if (presetId === "habagat") setViewScenario("yr5");
    else setViewScenario("normal");
  };

  const handleExportCsv = () => {
    if (!optResult) return;
    const stats = optResult.byScenario[viewScenario];
    const hubMap = new Map(dataset.hubs.map((h) => [h.id, h]));

    const rows = [
      [
        "Code",
        "Scenario",
        "Objective",
        "VehicleType",
        "ThresholdMin",
        "StagingFacility",
        "Municipality",
        "CoveredClusters",
        "FloodExposedDemandCovered",
        "TotalResidentsCovered",
      ],
    ];

    optResult.selectedHubIds.forEach((hid, idx) => {
      const hub = hubMap.get(hid);
      if (!hub) return;
      let count = 0;
      let expPop = 0;
      let rawPop = 0;
      for (const b of dataset.barangays) {
        const a = stats.assignedHubByBarangay[b.id];
        if (a && a.hubId === hid && a.travelTimeMin <= thresholdMin) {
          count++;
          expPop += getFloodExposedDemand(b, viewScenario);
          rawPop += b.population;
        }
      }
      rows.push([
        `H${idx + 1}`,
        viewScenario,
        optMode,
        vehicleType,
        String(thresholdMin),
        `"${hub.name}"`,
        `"${hub.lgu}"`,
        String(count),
        String(expPop),
        String(rawPop),
      ]);
    });

    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `agap-staging-plan-${viewScenario}-p${fleetSize}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const viewStats = optResult?.byScenario[viewScenario] ?? null;
  const hubMap = useMemo(() => new Map(dataset.hubs.map((h) => [h.id, h])), [dataset.hubs]);

  const hubSummaries = useMemo(() => {
    if (!optResult || !viewStats) return [];
    return optResult.selectedHubIds.map((hid, idx) => {
      const hub = hubMap.get(hid)!;
      const assigned: string[] = [];
      let rawPop = 0;
      let expPop = 0;
      for (const b of dataset.barangays) {
        const a = viewStats.assignedHubByBarangay[b.id];
        if (a && a.hubId === hid && a.travelTimeMin <= thresholdMin) {
          assigned.push(b.name);
          rawPop += b.population;
          expPop += getFloodExposedDemand(b, viewScenario);
        }
      }
      return {
        code: `H${idx + 1}`,
        hub,
        coveredCount: assigned.length,
        exposedPop: expPop,
        rawPop,
        sampleBarangays: assigned.slice(0, 3).join("; "),
      };
    });
  }, [optResult, viewStats, hubMap, dataset.barangays, thresholdMin, viewScenario]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 lg:h-screen lg:overflow-hidden">
      {/* Compact Utilitarian Top Header */}
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-slate-300 bg-white px-4">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold tracking-tight text-slate-950">AGAP</span>
          <span className="text-slate-300">|</span>
          <span className="hidden text-xs font-medium text-slate-600 sm:inline">
            Bulacan Province Pre-Storm Rescue Vehicle Staging &amp; Routing DSS
          </span>
          <span className="rounded-sm border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-900">
            Prototype Dataset
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden text-[11px] text-slate-500 md:inline">
            {isOnline ? "Status: Online (PWA Cached)" : "Status: Offline Mode"}
          </span>
          <button
            onClick={handleExportCsv}
            disabled={!optResult}
            className="rounded-sm border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50"
          >
            Export Staging CSV
          </button>
        </div>
      </header>

      {/* Main Split-Pane Workbench */}
      <div className="flex flex-1 flex-col lg:flex-row lg:overflow-hidden">
        {/* LEFT CONTROL RAIL */}
        <aside className="w-full shrink-0 overflow-y-auto border-b border-slate-300 bg-white lg:w-[348px] lg:border-b-0 lg:border-r">
          {/* Section 1: Hydromet Forecast & ML Classifier */}
          <div className="border-b border-slate-200 p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                1. Rainfall &amp; Scenario Model
              </h2>
              <span className="text-[11px] font-medium text-slate-500">Multinomial LogReg</span>
            </div>

            <label className="mb-2.5 block text-xs">
              <span className="mb-1 block font-medium text-slate-700">Weather Preset</span>
              <select
                value={activePresetId}
                onChange={(e) => {
                  if (e.target.value !== "custom") applyPreset(e.target.value);
                }}
                className="w-full rounded-sm border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-slate-600 focus:outline-none"
              >
                {STORM_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} - {p.subtitle}
                  </option>
                ))}
                {activePresetId === "custom" && (
                  <option value="custom">Custom Rainfall Profile</option>
                )}
              </select>
            </label>

            <div className="space-y-2 text-xs">
              {[
                { key: "west24h" as const, label: "West 24h (Malolos/Calumpit)", max: 300 },
                { key: "south24h" as const, label: "South 24h (Marilao/Meycauayan)", max: 300 },
                { key: "north24h" as const, label: "North/East 24h (Bustos/S. Miguel)", max: 300 },
                { key: "province72h" as const, label: "72h Basin Accumulation", max: 550 },
              ].map((item) => (
                <div key={item.key}>
                  <div className="mb-0.5 flex items-center justify-between">
                    <span className="text-slate-600">{item.label}</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={item.max}
                        value={rainfall[item.key]}
                        onChange={(e) => {
                          const v = Math.max(0, Math.min(item.max, Number(e.target.value) || 0));
                          setActivePresetId("custom");
                          setRainfall((prev) => ({ ...prev, [item.key]: v }));
                        }}
                        className="tabular-nums w-14 rounded-sm border border-slate-300 px-1.5 py-0.5 text-right font-mono text-[11px] text-slate-900"
                      />
                      <span className="text-[11px] text-slate-500">mm</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={item.max}
                    step={5}
                    value={rainfall[item.key]}
                    onChange={(e) => {
                      setActivePresetId("custom");
                      setRainfall((prev) => ({ ...prev, [item.key]: Number(e.target.value) }));
                    }}
                    className="h-1 w-full cursor-pointer accent-slate-800"
                  />
                </div>
              ))}
            </div>

            {/* Compact Tabular Scenario Readout */}
            <table className="tabular-nums mt-3 w-full border-collapse border border-slate-200 text-[11px]">
              <thead>
                <tr className="bg-slate-100 text-left text-slate-600">
                  <th className="border-b border-slate-200 px-2 py-1 font-semibold">Scenario</th>
                  <th className="border-b border-slate-200 px-2 py-1 text-right font-semibold">
                    P(s | x)
                  </th>
                  <th className="border-b border-slate-200 px-2 py-1 text-center font-semibold">
                    In MILP (&alpha;={ALPHA_RELIABLE_TARGET})
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(["normal", "yr5", "yr25"] as const).map((sc) => {
                  const pct = (mlPrediction.probabilities[sc] * 100).toFixed(1);
                  const isPred = mlPrediction.predictedScenario === sc;
                  const inMilp =
                    sc === "normal"
                      ? operationalMode === "normal_hq"
                        ? "HQ Only"
                        : "Excluded"
                      : activeScenarios.includes(sc)
                      ? "Yes"
                      : "No";
                  return (
                    <tr key={sc} className={isPred ? "bg-slate-50 font-semibold" : ""}>
                      <td className="px-2 py-1 text-slate-800">
                        {SCENARIO_LABELS[sc].short}
                        {isPred ? " (Modal)" : ""}
                      </td>
                      <td className="px-2 py-1 text-right font-mono text-slate-800">{pct}%</td>
                      <td className="px-2 py-1 text-center font-mono text-slate-700">{inMilp}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
              <span>24h PAGASA Advisory Baseline:</span>
              <span className="font-semibold text-slate-800">
                {mlPrediction.pagasaBaseline.warning} ({SCENARIO_LABELS[mlPrediction.pagasaBaseline.mappedScenario].short})
              </span>
            </div>
            <div
              className={`mt-2 rounded-sm border px-2 py-1.5 text-[11px] ${
                operationalMode === "normal_hq"
                  ? "border-teal-300 bg-teal-50 text-teal-900"
                  : "border-slate-300 bg-slate-50 text-slate-800"
              }`}
            >
              <strong>
                {operationalMode === "normal_hq"
                  ? "Standby Trigger: Remain at Normal / HQ Operations"
                  : "Mobilization Triggered: Pre-Positioning Active"}
              </strong>
              <div className="mt-0.5 text-[10.5px] text-slate-600">
                {operationalMode === "normal_hq"
                  ? `Combined flood risk ${(alphaSelection.combinedFloodProb * 100).toFixed(1)}% <= 15% (1 - alpha). Dry-day demand is not mixed into flood MILP.`
                  : `Flood risk ${(alphaSelection.combinedFloodProb * 100).toFixed(1)}% (> 15%). Optimizing strictly over flood scenarios S = {${activeScenarios.map((s) => SCENARIO_LABELS[s].short).join(", ")}}.`}
              </div>
            </div>
          </div>

          {/* Section 2: MILP Formulation & Constraints */}
          <div className="border-b border-slate-200 p-3.5">
            <h2 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-700">
              2. Optimization Formulation
            </h2>

            <div className="space-y-3 text-xs">
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700">Objective Criterion</span>
                <select
                  value={optMode}
                  onChange={(e) => setOptMode(e.target.value as OptimizationMode)}
                  className="w-full rounded-sm border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-slate-600 focus:outline-none"
                >
                  <option value="minimax_regret">
                    Relative Minimax Regret (Default, 2-Step Lexicographic)
                  </option>
                  <option value="robust_maximin">
                    Relative Maximin (Worst-Case Exposed Coverage %)
                  </option>
                  <option value="expected_coverage">
                    Stochastic Expected Coverage (ML Prob-Weighted)
                  </option>
                </select>
              </label>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-medium text-slate-700">Rescue Fleet Budget (p)</span>
                  <span className="tabular-nums font-mono font-semibold text-slate-900">
                    p = {fleetSize} vehicles
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={12}
                  step={1}
                  value={fleetSize}
                  onChange={(e) => setFleetSize(Number(e.target.value))}
                  className="h-1 w-full cursor-pointer accent-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="mb-1 block font-medium text-slate-700">Time Threshold (T)</span>
                  <div className="inline-flex w-full rounded-sm border border-slate-300 bg-slate-100 p-0.5">
                    {[15, 20, 30].map((t) => (
                      <button
                        key={t}
                        onClick={() => setThresholdMin(t)}
                        className={`tabular-nums flex-1 rounded-sm py-1 text-[11px] font-medium ${
                          thresholdMin === t
                            ? "bg-slate-900 text-white"
                            : "text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {t}m
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-1 block font-medium text-slate-700">Vehicle Class</span>
                  <select
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                    className="w-full rounded-sm border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                  >
                    <option value="rescue_truck">High-Clearance (&lt;0.5m)</option>
                    <option value="ambulance">Std. Ambulance (Dry)</option>
                  </select>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 pt-0.5">
                <input
                  type="checkbox"
                  checked={include100yrStress}
                  onChange={(e) => setInclude100yrStress(e.target.checked)}
                  className="h-3.5 w-3.5 accent-slate-900"
                />
                <span className="text-xs text-slate-700">
                  Include 100-Yr NOAH scenario in uncertainty set
                </span>
              </label>
            </div>
          </div>

          {/* Section 3: Solver Diagnostics */}
          <div className="p-3.5">
            <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-700">
              3. MILP Solver Diagnostics
            </h2>
            <dl className="tabular-nums divide-y divide-slate-200 border border-slate-200 bg-slate-50 text-[11px]">
              <div className="flex justify-between px-2.5 py-1.5">
                <dt className="text-slate-600">Solver / Status</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {solving
                    ? "Solving..."
                    : `${optResult?.solverEngine} (${optResult?.solverStatus})`}
                </dd>
              </div>
              <div className="flex justify-between px-2.5 py-1.5">
                <dt className="text-slate-600">MILP Solve Time</dt>
                <dd className="font-mono text-slate-900">
                  {optResult
                    ? `${optResult.solveTimeMs} ms (P1: ${optResult.timingBreakdown.stage2Pass1Ms}, P2: ${optResult.timingBreakdown.stage2Pass2Ms})`
                    : "--"}
                </dd>
              </div>
              <div className="flex justify-between px-2.5 py-1.5">
                <dt className="text-slate-600">Matrix / Stage-1 Ideals</dt>
                <dd className="font-mono text-slate-900">
                  {optResult
                    ? `${optResult.timingBreakdown.matrixPrepMs} ms / ${optResult.timingBreakdown.stage1IdealMs} ms`
                    : "--"}
                </dd>
              </div>
              <div className="flex justify-between px-2.5 py-1.5">
                <dt className="text-slate-600">Vars (Thm 2: Bin x / Cont y)</dt>
                <dd className="font-mono text-slate-900">
                  {optResult
                    ? `${optResult.lpDiagnostics.binaryHubVarCount} bin / ${optResult.lpDiagnostics.continuousCoverageVarCount} cont`
                    : "--"}
                </dd>
              </div>
              <div className="flex justify-between px-2.5 py-1.5">
                <dt className="text-slate-600">Active Flood Set (S)</dt>
                <dd className="font-mono text-slate-900">
                  {operationalMode === "normal_hq"
                    ? "Normal (HQ Standby)"
                    : activeScenarios.map((s) => SCENARIO_LABELS[s].short).join(", ")}
                </dd>
              </div>
              <div className="flex justify-between px-2.5 py-1.5">
                <dt className="text-slate-600">Max Relative Regret</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {optResult
                    ? `${optResult.maxRegretPct}% (${optResult.maxRegretExposed.toLocaleString()} exp)`
                    : "--"}
                </dd>
              </div>
              <div className="flex justify-between px-2.5 py-1.5">
                <dt className="text-slate-600">Exact Gain vs. Greedy</dt>
                <dd className="font-mono text-slate-900">
                  {optResult
                    ? optResult.greedyGapExposed > 0
                      ? optMode === "expected_coverage"
                        ? `+${optResult.greedyGapExposed.toLocaleString()} exposed`
                        : `+${optResult.greedyGapExposed} pp`
                      : "0 (Greedy tied optimal)"
                    : "--"}
                </dd>
              </div>
            </dl>

            <p className="mt-2.5 text-[10.5px] leading-snug text-slate-500">
              Note: Demand weights w(i,s) scale barangay population by flood-exposure severity so
              scarce rescue trucks prioritize flood-affected corridors rather than dry upland areas.
              Advisory tool only; live dispatch stays with Bulacan PDRRMO.
            </p>
          </div>
        </aside>

        {/* RIGHT WORKSPACE: Summary Strip + GIS Map + Analytical Drawer */}
        <section className="flex min-w-0 flex-1 flex-col lg:overflow-hidden">
          {/* Compact Inline Metrics & Map Layer Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 bg-white px-4 py-2">
            <div className="tabular-nums flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
              <div>
                <span className="text-slate-500">Worst-Case Exposed Covered: </span>
                <strong className="font-mono text-slate-950">
                  {optResult ? `${optResult.worstExposedPct}%` : "--"}
                </strong>
                {optResult && (
                  <span className="ml-1.5 text-[11px] text-teal-800">
                    (+{optResult.gainExposedPctPoints} pp vs. HQ)
                  </span>
                )}
              </div>
              <div className="hidden h-3.5 w-px bg-slate-300 sm:block" />
              <div>
                <span className="text-slate-500">
                  {SCENARIO_LABELS[viewScenario].short} Exposed Covered:{" "}
                </span>
                <strong className="font-mono text-slate-950">
                  {viewStats
                    ? `${viewStats.exposedCoveragePct}% (${viewStats.exposedReachablePct}% of land-reachable)`
                    : "--"}
                </strong>
              </div>
              <div className="hidden h-3.5 w-px bg-slate-300 sm:block" />
              <div>
                <span className="text-slate-500">Road-Isolated ({SCENARIO_LABELS[viewScenario].short}): </span>
                <strong className="font-mono text-rose-800">
                  {viewStats
                    ? `${viewStats.isolatedCount} clusters (${viewStats.isolatedPopulation.toLocaleString()} pop)`
                    : "--"}
                </strong>
              </div>
            </div>

            {/* Map Layer & Scenario Switcher */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-sm border border-slate-300 bg-slate-100 p-0.5 text-[11px]">
                {(["normal", "yr5", "yr25", "yr100"] as ScenarioId[]).map((sc) => (
                  <button
                    key={sc}
                    onClick={() => setViewScenario(sc)}
                    className={`rounded-sm px-2 py-0.5 font-medium ${
                      viewScenario === sc
                        ? "bg-slate-900 text-white"
                        : "text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {SCENARIO_LABELS[sc].short}
                  </button>
                ))}
              </div>

              <label className="flex cursor-pointer items-center gap-1 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={showFloodZones}
                  onChange={(e) => setShowFloodZones(e.target.checked)}
                  className="accent-slate-800"
                />
                Hazard Polygons
              </label>
              <label className="flex cursor-pointer items-center gap-1 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={showRoads}
                  onChange={(e) => setShowRoads(e.target.checked)}
                  className="accent-slate-800"
                />
                Road Graph
              </label>
            </div>
          </div>

          {/* Map Canvas */}
          <div className="relative h-[430px] w-full flex-1 bg-slate-200 lg:h-auto">
            {optResult && (
              <BulacanMap
                dataset={dataset}
                result={optResult}
                viewScenario={viewScenario}
                vehicleType={vehicleType}
                thresholdMin={thresholdMin}
                showFloodZones={showFloodZones}
                showRoads={showRoads}
                selectedBarangayId={selectedBarangayId}
                activeRoute={activeRoute}
                onSelectBarangay={setSelectedBarangayId}
              />
            )}

            {/* Crisp Cartographic Legend Overlay */}
            <div className="pointer-events-auto absolute bottom-2.5 left-2.5 z-[400] rounded-sm border border-slate-300 bg-white/95 px-2.5 py-1.5 text-[11px] text-slate-700 shadow-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-teal-700" /> Covered (&le;{thresholdMin}m)
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-600" /> Uncovered (&gt;{thresholdMin}m)
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-rose-700" /> Road-Isolated
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-3 rounded-[2px] bg-slate-900" /> Staging Hub (H1-Hp)
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-3 border border-blue-700 bg-blue-500/30" /> Flood Extent
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block w-3.5 border-t-2 border-dashed border-red-600" /> Submerged Road
                </span>
              </div>
            </div>

            {/* Selected Demand Node Route Readout */}
            {selectedBarangay && viewStats && (
              <div className="pointer-events-auto absolute right-2.5 top-2.5 z-[400] max-w-md rounded-sm border border-slate-300 bg-white/95 px-3 py-2 text-xs shadow-xs">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold text-slate-900">
                    {selectedBarangay.name} ({selectedBarangay.lgu})
                  </span>
                  <span className="tabular-nums font-mono text-[11px] text-slate-600">
                    Exposed: {getFloodExposedDemand(selectedBarangay, viewScenario).toLocaleString()}
                  </span>
                </div>
                {viewStats.isolatedBarangayIds.includes(selectedBarangay.id) ? (
                  <div className="mt-1 font-medium text-rose-800">
                    Road-isolated in {SCENARIO_LABELS[viewScenario].short} - requires water /
                    amphibious rescue unit.
                  </div>
                ) : activeRoute && activeRoute.reachable ? (
                  <div className="mt-1 text-[11px] text-slate-700">
                    <div className="tabular-nums font-mono font-semibold text-slate-900">
                      ETA {activeRoute.travelTimeMin} min ({activeRoute.distanceKm} km)
                      {activeRoute.passesShallowFlood ? " · Shallow-flood slowdown" : " · Dry road"}
                    </div>
                    <div className="mt-0.5 text-slate-600">
                      Path: {activeRoute.edgeNames.join(" -> ")}
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 text-[11px] text-amber-800">
                    No dry land path from currently selected hubs.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Analytical Data Sheet */}
          <div className="flex h-[228px] shrink-0 flex-col border-t border-slate-300 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-3">
              <div className="flex items-center">
                {[
                  { id: "staging" as const, label: `Recommended Staging Plan (${hubSummaries.length})` },
                  { id: "benchmarks" as const, label: "Method & Baseline Benchmark (SOP #3b)" },
                  { id: "scenarios" as const, label: "Scenario Regret & Isolation Matrix" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setBottomTab(tab.id)}
                    className={`border-b-2 px-3 py-1.5 text-xs font-semibold ${
                      bottomTab === tab.id
                        ? "border-slate-900 bg-white text-slate-950"
                        : "border-transparent text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="hidden text-[11px] text-slate-500 sm:inline">
                Inspecting: {SCENARIO_LABELS[viewScenario].label} · T = {thresholdMin} min
              </span>
            </div>

            <div className="flex-1 overflow-auto">
              {bottomTab === "staging" && (
                <table className="tabular-nums w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-[11px] text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
                    <tr>
                      <th className="px-3 py-1.5 font-semibold">Hub</th>
                      <th className="px-3 py-1.5 font-semibold">Staging Facility</th>
                      <th className="px-3 py-1.5 font-semibold">Municipality / City</th>
                      <th className="px-3 py-1.5 text-right font-semibold">Covered Clusters</th>
                      <th className="px-3 py-1.5 text-right font-semibold">
                        Exposed Demand Covered
                      </th>
                      <th className="px-3 py-1.5 text-right font-semibold">Total Residents</th>
                      <th className="px-3 py-1.5 font-semibold">Assigned Demand Clusters</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {hubSummaries.map((row) => (
                      <tr key={row.hub.id} className="hover:bg-slate-50">
                        <td className="px-3 py-1.5 font-mono font-bold text-slate-900">
                          {row.code}
                        </td>
                        <td className="px-3 py-1.5 font-medium text-slate-900">
                          {row.hub.name}
                          {row.hub.isCurrentBase ? " [HQ]" : ""}
                        </td>
                        <td className="px-3 py-1.5 text-slate-700">{row.hub.lgu}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-slate-800">
                          {row.coveredCount}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono font-semibold text-teal-800">
                          {row.exposedPop.toLocaleString()}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono text-slate-700">
                          {row.rawPop.toLocaleString()}
                        </td>
                        <td className="px-3 py-1.5 text-slate-500">
                          {row.sampleBarangays || "Standby reserve"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {bottomTab === "benchmarks" && optResult && (
                <table className="tabular-nums w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-[11px] text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
                    <tr>
                      <th className="px-3 py-1.5 font-semibold">Method / Baseline</th>
                      <th className="px-3 py-1.5 text-right font-semibold">
                        Worst-Case Exposed Covered
                      </th>
                      <th className="px-3 py-1.5 text-right font-semibold">
                        Expected Exposed Covered
                      </th>
                      <th className="px-3 py-1.5 text-right font-semibold">
                        Max Scenario Regret
                      </th>
                      <th className="px-3 py-1.5 text-right font-semibold">Runtime</th>
                      <th className="px-3 py-1.5 font-semibold">Selected Staging LGUs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {optResult.benchmarks.map((bRow) => (
                      <tr
                        key={bRow.methodId}
                        className={
                          bRow.methodId === "exact_selected"
                            ? "bg-slate-50 font-medium"
                            : "hover:bg-slate-50"
                        }
                      >
                        <td className="px-3 py-1.5 text-slate-900">{bRow.label}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-slate-900">
                          {bRow.worstExposedPct}%
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono text-slate-900">
                          {bRow.expectedExposedPct}%
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono text-slate-900">
                          {bRow.maxRegretExposed.toLocaleString()} ({bRow.maxRegretPct}%)
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono text-slate-600">
                          {bRow.runtimeMs} ms
                        </td>
                        <td className="px-3 py-1.5 text-slate-600">
                          {bRow.hubIds.map((id) => hubMap.get(id)?.lgu ?? id).join(", ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {bottomTab === "scenarios" && optResult && (
                <table className="tabular-nums w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-[11px] text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
                    <tr>
                      <th className="px-3 py-1.5 font-semibold">Scenario</th>
                      <th className="px-3 py-1.5 text-right font-semibold">
                        Single-Scenario Ideal (C_s*)
                      </th>
                      <th className="px-3 py-1.5 text-right font-semibold">Agap Plan Covered</th>
                      <th className="px-3 py-1.5 text-right font-semibold">Scenario Regret</th>
                      <th className="px-3 py-1.5 text-right font-semibold">Malolos HQ Only</th>
                      <th className="px-3 py-1.5 text-right font-semibold">Road-Isolated Pop</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(["normal", "yr5", "yr25", "yr100"] as ScenarioId[]).map((sc) => {
                      const st = optResult.byScenario[sc];
                      const bs = optResult.baselineByScenario[sc];
                      return (
                        <tr
                          key={sc}
                          className={sc === viewScenario ? "bg-slate-50" : "hover:bg-slate-50"}
                        >
                          <td className="px-3 py-1.5 font-medium text-slate-900">
                            {SCENARIO_LABELS[sc].label}
                            {activeScenarios.includes(sc) ? " *" : ""}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-slate-700">
                            {st.idealExposedDemand.toLocaleString()}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono font-semibold text-teal-800">
                            {st.exposedDemandCovered.toLocaleString()} ({st.exposedCoveragePct}%)
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-slate-800">
                            {st.scenarioRegret.toLocaleString()} ({st.scenarioRegretPct}%)
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-slate-600">
                            {bs.exposedCoveragePct}%
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-rose-800">
                            {st.isolatedPopulation.toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
