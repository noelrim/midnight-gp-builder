import { promises as fs } from "fs";
import path from "path";

const DATA_PATH = path.join(process.cwd(), "data", "runtime_upgrade_seed.json");

export async function POST(req) {
  const body = await req.json();

  // minimal validation
  if (!body || !body.goldenPaths || !body.catalogs) {
    return new Response(JSON.stringify({ ok: false, error: "Invalid payload" }), { status: 400 });
  }

  await fs.writeFile(DATA_PATH, JSON.stringify(body, null, 2), "utf-8");
  return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
}
