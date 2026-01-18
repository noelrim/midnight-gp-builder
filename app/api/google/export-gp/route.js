import { NextResponse } from "next/server";
import { getValidToken } from "../_auth.js";
import { promises as fs } from "fs";
import path from "path";

const DATA_PATH = path.join(process.cwd(), "data", "runtime_upgrade_seed.json");

function sanitizeSheetTitle(title) {
  const base = String(title || "Golden Path").replace(/[\[\]\*\?\/\\:]/g, " ").trim();
  return base.slice(0, 80) || "Golden Path";
}

function buildGpRows(model, gpId) {
  const gp = model.goldenPaths?.[gpId];
  if (!gp) return [];

  const rows = [];
  rows.push(["Golden Path", gp.title || gp.id]);
  rows.push(["Description", gp.description || ""]);
  rows.push([]);
  rows.push(["Scenarios"]);
  rows.push(["Scenario ID", "Title", "Description"]);

  const scenarios = Object.values(gp.changes || {});
  scenarios.forEach((sc) => {
    rows.push([sc.id, sc.title || sc.id, sc.description || ""]);
  });

  rows.push([]);
  rows.push(["Scenario Steps"]);
  rows.push(["Scenario ID", "Step ID", "Title", "Surface", "Actor", "Inputs", "Outputs", "Notes", "Catalog Step ID"]);

  scenarios.forEach((sc) => {
    const steps = Object.values(sc.steps || {});
    steps.forEach((step) => {
      rows.push([
        sc.id,
        step.id,
        step.title || "",
        step.surfaceId || "",
        step.primaryActorId || "",
        (step.inputs || []).join("; "),
        (step.outputs || []).join("; "),
        step.notes || "",
        step.catalogStepId || ""
      ]);
    });
  });

  rows.push([]);
  rows.push(["Scenario Edges"]);
  rows.push(["From", "To", "Type"]);
  (gp.scenarioEdges || []).forEach((edge) => {
    rows.push([edge.source, edge.target, edge.type || "dependsOn"]);
  });

  return rows;
}

async function createSheet(token, spreadsheetId, title) {
  const tryCreate = async (candidate) => {
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        requests: [{
          addSheet: { properties: { title: candidate } }
        }]
      })
    });

    if (!res.ok) {
      const text = await res.text();
      return { ok: false, error: text };
    }

    const data = await res.json();
    return { ok: true, title: data.replies?.[0]?.addSheet?.properties?.title || candidate };
  };

  const first = await tryCreate(title);
  if (first.ok) return first.title;

  if (String(first.error).toLowerCase().includes("already exists")) {
    const fallback = await tryCreate(`${title} ${new Date().toISOString().slice(0, 10)}`);
    if (fallback.ok) return fallback.title;
  }

  throw new Error(`Failed to add sheet: ${first.error}`);
}

async function writeValues(token, spreadsheetId, sheetTitle, rows) {
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(sheetTitle)}!A1:append?valueInputOption=RAW`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({ values: rows })
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to write sheet values: ${text}`);
  }
}

export async function POST(request) {
  const { token, cookie } = await getValidToken();
  if (!token) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const body = await request.json();
  const gpId = body?.gpId;
  const spreadsheetId = body?.spreadsheetId;
  if (!gpId || !spreadsheetId) {
    return NextResponse.json({ error: "Missing gpId or spreadsheetId" }, { status: 400 });
  }

  const raw = await fs.readFile(DATA_PATH, "utf-8");
  const model = JSON.parse(raw);

  const rows = buildGpRows(model, gpId);
  if (!rows.length) {
    return NextResponse.json({ error: "Golden Path not found" }, { status: 404 });
  }

  const sheetTitle = sanitizeSheetTitle(`GP - ${model.goldenPaths?.[gpId]?.title || gpId}`);
  const createdTitle = await createSheet(token.access_token, spreadsheetId, sheetTitle);
  await writeValues(token.access_token, spreadsheetId, createdTitle, rows);

  const response = NextResponse.json({ success: true, sheetTitle: createdTitle });
  if (cookie) response.cookies.set(cookie);
  return response;
}
