"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import type {
  BulacanDataset,
  OptimizationResult,
  RouteResult,
  ScenarioId,
  VehicleType,
} from "@/types/agap";
import { getEdgeTravelTimeMin } from "@/lib/routing";
import { getFloodExposedDemand } from "@/lib/robustMclp";

interface BulacanMapProps {
  dataset: BulacanDataset;
  result: OptimizationResult;
  viewScenario: ScenarioId;
  vehicleType: VehicleType;
  thresholdMin: number;
  showFloodZones: boolean;
  showRoads: boolean;
  selectedBarangayId: string | null;
  activeRoute: RouteResult | null;
  onSelectBarangay: (barangayId: string) => void;
}

export default function BulacanMap({
  dataset,
  result,
  viewScenario,
  vehicleType,
  thresholdMin,
  showFloodZones,
  showRoads,
  selectedBarangayId,
  activeRoute,
  onSelectBarangay,
}: BulacanMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<{
    flood: L.LayerGroup;
    roads: L.LayerGroup;
    route: L.LayerGroup;
    barangays: L.LayerGroup;
    hubs: L.LayerGroup;
  } | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [14.89, 120.91],
      zoom: 11,
      zoomControl: true,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      className: "agap-carto-tiles",
    }).addTo(map);

    const layers = {
      flood: L.layerGroup().addTo(map),
      roads: L.layerGroup().addTo(map),
      route: L.layerGroup().addTo(map),
      barangays: L.layerGroup().addTo(map),
      hubs: L.layerGroup().addTo(map),
    };

    mapRef.current = map;
    layersRef.current = layers;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return;

    layers.flood.clearLayers();
    layers.roads.clearLayers();
    layers.route.clearLayers();
    layers.barangays.clearLayers();
    layers.hubs.clearLayers();

    const nodeMap = new Map(dataset.roadNodes.map((n) => [n.id, n]));
    const selectedHubSet = new Set(result.selectedHubIds);
    const scenStats = result.byScenario[viewScenario];
    const isolatedSet = new Set(scenStats.isolatedBarangayIds);

    // 1. Hydrologic blue hazard polygons (NOAH depth convention: light -> medium -> deep blue)
    if (showFloodZones && viewScenario !== "normal") {
      const targetZones = dataset.floodZones.filter((z) => z.scenario === viewScenario);
      for (const z of targetZones) {
        const stroke = z.level === 3 ? "#1e3a8a" : z.level === 2 ? "#1d4ed8" : "#3b82f6";
        const fill = z.level === 3 ? "#1d4ed8" : z.level === 2 ? "#3b82f6" : "#60a5fa";
        const depthText =
          z.level === 3 ? "High (>1.5m)" : z.level === 2 ? "Medium (0.5-1.5m)" : "Low (<0.5m)";

        L.polygon(z.coordinates, {
          color: stroke,
          weight: 1.2,
          fillColor: fill,
          fillOpacity: z.level === 3 ? 0.28 : 0.18,
        })
          .bindTooltip(`<strong>${z.name}</strong><br/>Hazard Class: ${depthText}`, {
            sticky: true,
          })
          .addTo(layers.flood);
      }
    }

    // 2. Road network graph
    if (showRoads) {
      for (const edge of dataset.roadEdges) {
        const n1 = nodeMap.get(edge.from);
        const n2 = nodeMap.get(edge.to);
        if (!n1 || !n2) continue;
        const evalEdge = getEdgeTravelTimeMin(edge, viewScenario, vehicleType);

        let color = "#64748b";
        let weight = 1.4;
        let opacity = 0.65;
        let dashArray: string | undefined = undefined;

        if (!evalEdge.passable) {
          color = "#dc2626";
          weight = 1.9;
          opacity = 0.85;
          dashArray = "4 4";
        } else if (evalEdge.isShallowFlood) {
          color = "#d97706";
          weight = 2.0;
          opacity = 0.85;
        } else if (edge.isBridgeOrElevated) {
          color = "#334155";
          weight = 2.4;
          opacity = 0.85;
        }

        L.polyline(
          [
            [n1.lat, n1.lng],
            [n2.lat, n2.lng],
          ],
          { color, weight, opacity, dashArray }
        )
          .bindTooltip(
            `<strong>${edge.name}</strong><br/>${
              !evalEdge.passable
                ? "Impassable (Submerged)"
                : evalEdge.isShallowFlood
                ? `Passable Slowed (${evalEdge.timeMin.toFixed(1)} min)`
                : edge.isBridgeOrElevated
                ? `Elevated Corridor (${evalEdge.timeMin.toFixed(1)} min)`
                : `Passable (${evalEdge.timeMin.toFixed(1)} min)`
            }`,
            { sticky: true }
          )
          .addTo(layers.roads);
      }
    }

    // 3. Cased shortest-path advisory route polyline
    if (activeRoute && activeRoute.reachable && activeRoute.coordinates.length >= 2) {
      L.polyline(activeRoute.coordinates, {
        color: "#ffffff",
        weight: 6.5,
        opacity: 0.95,
      }).addTo(layers.route);

      L.polyline(activeRoute.coordinates, {
        color: "#0f172a",
        weight: 3.2,
        opacity: 0.95,
      })
        .bindTooltip(
          `Advisory Route: ${activeRoute.travelTimeMin} min (${activeRoute.distanceKm} km)`,
          { sticky: true }
        )
        .addTo(layers.route);
    }

    // 4. Barangay demand centroids
    for (const b of dataset.barangays) {
      const assignment = scenStats.assignedHubByBarangay[b.id];
      const isIsolated = isolatedSet.has(b.id);
      const isCovered = !isIsolated && assignment !== null && assignment.travelTimeMin <= thresholdMin;
      const isSelected = b.id === selectedBarangayId;
      const wExp = getFloodExposedDemand(b, viewScenario);

      let fillColor = "#d97706"; // uncovered (>T)
      let strokeColor = "#78350f";
      let statusLabel = assignment
        ? `Uncovered (${assignment.travelTimeMin} min > ${thresholdMin} min)`
        : "Uncovered";

      if (viewScenario !== "normal" && wExp === 0) {
        fillColor = "#cbd5e1"; // dry / zero flood exposure in this scenario
        strokeColor = "#64748b";
        statusLabel = "Unflooded (0 flood-exposed demand)";
      } else if (isIsolated) {
        fillColor = "#be123c"; // road-isolated
        strokeColor = "#4c0519";
        statusLabel = "Road-Isolated (Water / Amphibious Rescue)";
      } else if (isCovered) {
        fillColor = "#0f766e"; // covered within T
        strokeColor = "#134e4a";
        statusLabel = `Covered (${assignment!.travelTimeMin} min)`;
      }

      const radius = Math.max(4.5, Math.min(8.5, Math.sqrt(wExp / 1800)));

      const marker = L.circleMarker([b.lat, b.lng], {
        radius: isSelected ? radius + 2.5 : radius,
        fillColor,
        color: isSelected ? "#0f172a" : strokeColor,
        weight: isSelected ? 2.5 : 1.2,
        fillOpacity: 0.88,
      });

      marker.bindTooltip(
        `<strong>${b.name}</strong> (${b.lgu})<br/>` +
          `Exposed Demand: ${wExp.toLocaleString()} · Pop: ${b.population.toLocaleString()}<br/>` +
          `Status: ${statusLabel}`,
        { direction: "top" }
      );
      marker.on("click", () => onSelectBarangay(b.id));
      marker.addTo(layers.barangays);
    }

    // 5. Staging hubs (square engineering markers for selected hubs; subtle nodes for candidates)
    let rankCounter = 1;
    for (const hub of dataset.hubs) {
      const isSelected = selectedHubSet.has(hub.id);
      const isDry = hub.dryInScenarios[viewScenario];

      if (isSelected) {
        const code = `H${rankCounter++}`;
        const bg = hub.isCurrentBase ? "#1e3a8a" : "#0f172a";
        const icon = L.divIcon({
          className: "agap-station-icon",
          html: `<div style="display:flex;align-items:center;justify-content:center;width:24px;height:20px;border-radius:3px;background:${bg};border:1.5px solid #ffffff;color:#ffffff;font-weight:700;font-size:10px;letter-spacing:0.02em;box-shadow:0 1px 4px rgba(15,23,42,0.45);">${code}</div>`,
          iconSize: [24, 20],
          iconAnchor: [12, 10],
        });

        L.marker([hub.lat, hub.lng], { icon, zIndexOffset: 500 })
          .bindTooltip(
            `<strong>[${code}] ${hub.name}</strong><br/>${
              hub.isCurrentBase ? "Current PDRRMO Central HQ" : "Pre-Positioned Staging Hub"
            }`,
            { direction: "top" }
          )
          .addTo(layers.hubs);
      } else {
        L.circleMarker([hub.lat, hub.lng], {
          radius: hub.isCurrentBase ? 5 : 3.5,
          fillColor: !isDry ? "#dc2626" : hub.isCurrentBase ? "#1d4ed8" : "#94a3b8",
          color: "#334155",
          weight: 1,
          fillOpacity: 0.85,
        })
          .bindTooltip(
            `<strong>${hub.name}</strong><br/>${
              !isDry
                ? "Ineligible (Flooded in Scenario)"
                : hub.isCurrentBase
                ? "Current PDRRMO HQ (Not Selected)"
                : "Candidate Hub (Unselected)"
            }`,
            { direction: "top" }
          )
          .addTo(layers.hubs);
      }
    }
  }, [
    dataset,
    result,
    viewScenario,
    vehicleType,
    thresholdMin,
    showFloodZones,
    showRoads,
    selectedBarangayId,
    activeRoute,
    onSelectBarangay,
  ]);

  return <div ref={containerRef} className="h-full w-full" />;
}
