import fs from "node:fs";
import path from "node:path";
import AgapDashboard from "@/components/AgapDashboard";
import type { BulacanDataset } from "@/types/agap";

export default function HomePage() {
  const dataPath = path.join(process.cwd(), "public", "data", "bulacan_prototype.json");
  const dataset = JSON.parse(fs.readFileSync(dataPath, "utf-8")) as BulacanDataset;

  return <AgapDashboard dataset={dataset} />;
}
