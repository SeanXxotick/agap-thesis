/**
 * Verifies exact Minimax Regret MILP + Flood-Exposed Demand Weights + Greedy benchmark
 * using HiGHS directly in Node.
 */
import fs from "node:fs";
import path from "node:path";
import highsLoader from "highs";

const dataPath = path.resolve("c:/Users/XxotickSXC/Desktop/Thesis/agap/agap-web/public/data/bulacan_prototype.json");
const dataset = JSON.parse(fs.readFileSync(dataPath, "utf-8"));

const EXPOSURE = { 0: 0.0, 1: 0.3, 2: 0.7, 3: 1.0 };
const wExp = (b, s) => (s === "normal" ? b.population : Math.round(b.population * EXPOSURE[b.floodLevel[s]]));

function getEdgeTime(edge, scenario, vehicleType) {
  const fl = edge.isBridgeOrElevated ? 0 : edge.floodLevel[scenario];
  if (fl === 0) return (edge.lengthKm / edge.baseSpeedKmh) * 60;
  if (fl === 1 && vehicleType === "rescue_truck") return (edge.lengthKm / (edge.baseSpeedKmh * 0.55)) * 60;
  return Infinity;
}

function computeMatrix(scenario, vehicleType) {
  const adj = new Map(dataset.roadNodes.map((n) => [n.id, []]));
  for (const e of dataset.roadEdges) {
    const t = getEdgeTime(e, scenario, vehicleType);
    if (!isFinite(t)) continue;
    adj.get(e.from).push({ to: e.to, t });
    adj.get(e.to).push({ to: e.from, t });
  }
  const matrix = {};
  for (const h of dataset.hubs) {
    matrix[h.id] = {};
    if (!h.dryInScenarios[scenario]) {
      for (const b of dataset.barangays) matrix[h.id][b.id] = Infinity;
      continue;
    }
    const dist = new Map(dataset.roadNodes.map((n) => [n.id, Infinity]));
    const vis = new Set();
    dist.set(h.nodeId, 0);
    while (true) {
      let u = null, best = Infinity;
      for (const [id, d] of dist) if (!vis.has(id) && d < best) { best = d; u = id; }
      if (!u || !isFinite(best)) break;
      vis.add(u);
      for (const nb of adj.get(u)) {
        if (!vis.has(nb.to) && best + nb.t < dist.get(nb.to)) dist.set(nb.to, best + nb.t);
      }
    }
    for (const b of dataset.barangays) matrix[h.id][b.id] = dist.get(b.nodeId);
  }
  return matrix;
}

const highs = await highsLoader();
const scenarios = ["yr5", "yr25"];
const matrices = Object.fromEntries(scenarios.map((s) => [s, computeMatrix(s, "rescue_truck")]));
const eligible = dataset.hubs.filter((h) => scenarios.every((s) => h.dryInScenarios[s]));
const p = 5, T = 20;

// 1. Single-scenario ideal C_s*
const ideal = {};
for (const s of scenarios) {
  const hv = new Map(eligible.map((h, i) => [h.id, `x${i}`]));
  const bin = [...hv.values()];
  const cons = [`  fleet: ${bin.join(" + ")} <= ${p}`];
  const obj = [];
  dataset.barangays.forEach((b, idx) => {
    const cov = eligible.filter((h) => matrices[s][h.id][b.id] <= T).map((h) => hv.get(h.id));
    if (!cov.length) return;
    const y = `y_${idx}`;
    bin.push(y);
    cons.push(`  c_${idx}: ${y} - ${cov.join(" - ")} <= 0`);
    obj.push(`${(wExp(b, s) / 1000).toFixed(4)} ${y}`);
  });
  const lp = `Maximize\n obj:\n  ${obj.join(" + ")}\nSubject To\n${cons.join("\n")}\nBinary\n  ${bin.join(" ")}\nEnd`;
  const sol = highs.solve(lp);
  const picked = eligible.filter((h) => (sol.Columns[hv.get(h.id)]?.Primal ?? 0) > 0.5);
  let tot = 0;
  for (const b of dataset.barangays) {
    if (picked.some((h) => matrices[s][h.id][b.id] <= T)) tot += wExp(b, s);
  }
  ideal[s] = tot;
  console.log(`Ideal ${s} (C_s*=${tot}):`, picked.map((h) => h.lgu).join(", "));
}

// 2. Minimax Regret MILP
const hv = new Map(eligible.map((h, i) => [h.id, `x${i}`]));
const bin = [...hv.values()];
const cons = [`  fleet: ${bin.join(" + ")} <= ${p}`];
const signed = [{ sign: "+", coef: "1", varName: "r" }];

scenarios.forEach((s, sIdx) => {
  const scenTerms = [];
  dataset.barangays.forEach((b, bIdx) => {
    const cov = eligible.filter((h) => matrices[s][h.id][b.id] <= T).map((h) => hv.get(h.id));
    if (!cov.length) return;
    const y = `y_${sIdx}_${bIdx}`;
    bin.push(y);
    cons.push(`  c_${sIdx}_${bIdx}: ${y} - ${cov.join(" - ")} <= 0`);
    const wk = (wExp(b, s) / 1000).toFixed(4);
    scenTerms.push(`${wk} ${y}`);
    signed.push({ sign: "-", coef: (0.001 * 0.5 * Number(wk)).toFixed(6), varName: y });
  });
  cons.push(`  reg_${sIdx}: r + ${scenTerms.join(" + ")} >= ${(ideal[s] / 1000).toFixed(4)}`);
});

const objLines = [];
for (let i = 0; i < signed.length; i += 6) {
  const slice = signed.slice(i, i + 6);
  objLines.push("  " + slice.map((t, j) => (i === 0 && j === 0 ? `${t.coef} ${t.varName}` : `${t.sign} ${t.coef} ${t.varName}`)).join(" "));
}

const regretLp = `Minimize\n obj:\n${objLines.join("\n")}\nSubject To\n${cons.join("\n")}\nBounds\n  0 <= r\nBinary\n  ${bin.join(" ")}\nEnd`;
const solR = highs.solve(regretLp);
const regretHubs = eligible.filter((h) => (solR.Columns[hv.get(h.id)]?.Primal ?? 0) > 0.5);

console.log("Minimax Regret Status:", solR.Status);
console.log("Minimax Regret Hubs (p=5, T=20m):", regretHubs.map((h) => h.lgu).join(", "));
for (const s of scenarios) {
  let cov = 0, tot = 0;
  for (const b of dataset.barangays) {
    const w = wExp(b, s);
    tot += w;
    if (regretHubs.some((h) => matrices[s][h.id][b.id] <= T)) cov += w;
  }
  console.log(`  ${s}: Exposed Covered=${cov}/${tot} (${((cov / tot) * 100).toFixed(1)}%) | Regret=${ideal[s] - cov}`);
}
