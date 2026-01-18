import { promises as fs } from "fs";
import path from "path";

const DATA_PATH = path.join(process.cwd(), "data", "runtime_upgrade_seed.json");

export async function GET() {
  const raw = await fs.readFile(DATA_PATH, "utf-8");
  return new Response(raw, { headers: { "content-type": "application/json" } });
}
