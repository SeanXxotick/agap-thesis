import type {
  BulacanDataset,
  FloodLevel,
  RoadEdge,
  RouteResult,
  ScenarioId,
  VehicleType,
} from "@/types/agap";

/**
 * Flood-depth road passability and travel-time model adapted from Green et al. (2017)
 * mapped onto Project NOAH hazard classes:
 * - Dry (Level 0) or elevated bridge/viaduct: base travel speed
 * - Low (< 0.5m, Level 1):
 *     - High-clearance rescue truck: passable at 55% speed (1.82x travel time)
 *     - Standard ambulance: impassable (blocks low-clearance vehicles)
 * - Medium (0.5-1.5m, Level 2) & High (> 1.5m, Level 3): impassable for all land vehicles
 */
export function getEdgeTravelTimeMin(
  edge: RoadEdge,
  scenario: ScenarioId,
  vehicleType: VehicleType
): { passable: boolean; timeMin: number; isShallowFlood: boolean } {
  const fl: FloodLevel = edge.isBridgeOrElevated ? 0 : edge.floodLevel[scenario];

  if (fl === 0) {
    return {
      passable: true,
      timeMin: (edge.lengthKm / edge.baseSpeedKmh) * 60,
      isShallowFlood: false,
    };
  }

  if (fl === 1 && vehicleType === "rescue_truck") {
    const slowedSpeed = edge.baseSpeedKmh * 0.55;
    return {
      passable: true,
      timeMin: (edge.lengthKm / slowedSpeed) * 60,
      isShallowFlood: true,
    };
  }

  return { passable: false, timeMin: Infinity, isShallowFlood: false };
}

interface AdjEntry {
  to: string;
  edge: RoadEdge;
  timeMin: number;
  isShallowFlood: boolean;
}

function buildAdjacency(
  dataset: BulacanDataset,
  scenario: ScenarioId,
  vehicleType: VehicleType
): Map<string, AdjEntry[]> {
  const adj = new Map<string, AdjEntry[]>();
  for (const node of dataset.roadNodes) {
    adj.set(node.id, []);
  }
  for (const edge of dataset.roadEdges) {
    const res = getEdgeTravelTimeMin(edge, scenario, vehicleType);
    if (!res.passable) continue;
    adj.get(edge.from)?.push({
      to: edge.to,
      edge,
      timeMin: res.timeMin,
      isShallowFlood: res.isShallowFlood,
    });
    adj.get(edge.to)?.push({
      to: edge.from,
      edge,
      timeMin: res.timeMin,
      isShallowFlood: res.isShallowFlood,
    });
  }
  return adj;
}

interface HeapItem {
  nodeId: string;
  dist: number;
}

/**
 * Binary min-heap priority queue supporting O(log |V|) push and pop
 * for scalable Dijkstra shortest-path computation on large OSM graphs.
 */
class MinHeap {
  private heap: HeapItem[] = [];

  get size(): number {
    return this.heap.length;
  }

  push(item: HeapItem): void {
    this.heap.push(item);
    this.bubbleUp(this.heap.length - 1);
  }

  pop(): HeapItem | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0];
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(idx: number): void {
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.heap[parent].dist <= this.heap[idx].dist) break;
      const tmp = this.heap[parent];
      this.heap[parent] = this.heap[idx];
      this.heap[idx] = tmp;
      idx = parent;
    }
  }

  private sinkDown(idx: number): void {
    const n = this.heap.length;
    while (true) {
      const left = (idx << 1) + 1;
      const right = left + 1;
      let smallest = idx;
      if (left < n && this.heap[left].dist < this.heap[smallest].dist) {
        smallest = left;
      }
      if (right < n && this.heap[right].dist < this.heap[smallest].dist) {
        smallest = right;
      }
      if (smallest === idx) break;
      const tmp = this.heap[smallest];
      this.heap[smallest] = this.heap[idx];
      this.heap[idx] = tmp;
      idx = smallest;
    }
  }
}

/**
 * Single-source Dijkstra shortest path from startNodeId to all nodes in the graph
 * using a binary min-heap in O((|V| + |E|) log |V|) time.
 */
function runDijkstra(
  startNodeId: string,
  adj: Map<string, AdjEntry[]>
): {
  dist: Map<string, number>;
  prevNode: Map<string, string>;
  prevEdge: Map<string, AdjEntry>;
} {
  const dist = new Map<string, number>();
  const prevNode = new Map<string, string>();
  const prevEdge = new Map<string, AdjEntry>();
  const visited = new Set<string>();

  for (const nodeId of adj.keys()) {
    dist.set(nodeId, Infinity);
  }
  if (!adj.has(startNodeId)) {
    return { dist, prevNode, prevEdge };
  }
  dist.set(startNodeId, 0);

  const pq = new MinHeap();
  pq.push({ nodeId: startNodeId, dist: 0 });

  while (pq.size > 0) {
    const current = pq.pop()!;
    const u = current.nodeId;
    if (visited.has(u)) continue;
    visited.add(u);

    const best = current.dist;
    const neighbors = adj.get(u) ?? [];
    for (const entry of neighbors) {
      if (visited.has(entry.to)) continue;
      const alt = best + entry.timeMin;
      if (alt < (dist.get(entry.to) ?? Infinity)) {
        dist.set(entry.to, alt);
        prevNode.set(entry.to, u);
        prevEdge.set(entry.to, entry);
        pq.push({ nodeId: entry.to, dist: alt });
      }
    }
  }

  return { dist, prevNode, prevEdge };
}

/**
 * Precomputes hub-to-barangay shortest passable travel time matrix (minutes) for a scenario.
 */
export function computeTravelTimeMatrix(
  dataset: BulacanDataset,
  scenario: ScenarioId,
  vehicleType: VehicleType
): Record<string, Record<string, number>> {
  const adj = buildAdjacency(dataset, scenario, vehicleType);
  const matrix: Record<string, Record<string, number>> = {};

  for (const hub of dataset.hubs) {
    const row: Record<string, number> = {};
    if (!hub.dryInScenarios[scenario]) {
      for (const b of dataset.barangays) {
        row[b.id] = Infinity;
      }
      matrix[hub.id] = row;
      continue;
    }

    const { dist } = runDijkstra(hub.nodeId, adj);
    for (const b of dataset.barangays) {
      row[b.id] = dist.get(b.nodeId) ?? Infinity;
    }
    matrix[hub.id] = row;
  }

  return matrix;
}

/**
 * Computes the exact passable route polyline between a staging hub and a target barangay.
 */
export function findShortestRoute(
  dataset: BulacanDataset,
  hubId: string,
  barangayId: string,
  scenario: ScenarioId,
  vehicleType: VehicleType
): RouteResult {
  const hub = dataset.hubs.find((h) => h.id === hubId);
  const barangay = dataset.barangays.find((b) => b.id === barangayId);
  if (!hub || !barangay || !hub.dryInScenarios[scenario]) {
    return {
      reachable: false,
      travelTimeMin: Infinity,
      distanceKm: Infinity,
      nodeIds: [],
      coordinates: [],
      edgeNames: [],
      passesShallowFlood: false,
    };
  }

  const adj = buildAdjacency(dataset, scenario, vehicleType);
  const { dist, prevNode, prevEdge } = runDijkstra(hub.nodeId, adj);
  const totalTime = dist.get(barangay.nodeId) ?? Infinity;

  if (!isFinite(totalTime)) {
    return {
      reachable: false,
      travelTimeMin: Infinity,
      distanceKm: Infinity,
      nodeIds: [],
      coordinates: [],
      edgeNames: [],
      passesShallowFlood: false,
    };
  }

  const nodeMap = new Map(dataset.roadNodes.map((n) => [n.id, n]));
  const nodeIds: string[] = [];
  const edgeNames: string[] = [];
  let distanceKm = 0;
  let passesShallowFlood = false;

  let cur: string | undefined = barangay.nodeId;
  while (cur) {
    nodeIds.push(cur);
    const pe = prevEdge.get(cur);
    if (pe) {
      edgeNames.push(pe.edge.name);
      distanceKm += pe.edge.lengthKm;
      if (pe.isShallowFlood) passesShallowFlood = true;
    }
    cur = prevNode.get(cur);
  }

  nodeIds.reverse();
  edgeNames.reverse();

  const coordinates: [number, number][] = nodeIds
    .map((id) => nodeMap.get(id))
    .filter((n): n is NonNullable<typeof n> => Boolean(n))
    .map((n) => [n.lat, n.lng]);

  return {
    reachable: true,
    travelTimeMin: Number(totalTime.toFixed(1)),
    distanceKm: Number(distanceKm.toFixed(2)),
    nodeIds,
    coordinates,
    edgeNames,
    passesShallowFlood,
  };
}
