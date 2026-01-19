import { NextResponse } from "next/server";
import { getValidToken } from "../_auth.js";
import { promises as fs } from "fs";
import path from "path";

const DATA_PATH = path.join(process.cwd(), "data", "runtime_upgrade_seed.json");

function sanitizeSheetTitle(title) {
  const base = String(title || "Golden Path").replace(/[\[\]\*\?\/\\:]/g, " ").trim();
  return base.slice(0, 80) || "Golden Path";
}

function getSurfaceLabel(model, surfaceId) {
  return model?.catalogs?.surfaces?.[surfaceId]?.label || model?.catalogs?.surfaces?.[surfaceId]?.name || surfaceId || "";
}

function getActorLabel(model, actorId) {
  return model?.catalogs?.actors?.[actorId]?.label || model?.catalogs?.actors?.[actorId]?.name || actorId || "";
}

function sortByTitle(a, b) {
  return String(a?.title || "").localeCompare(String(b?.title || ""));
}

function orderScenarios(gp) {
  const scenarios = Object.values(gp.changes || {});
  const byId = new Map(scenarios.map((sc) => [sc.id, sc]));
  const indeg = new Map(scenarios.map((sc) => [sc.id, 0]));
  const children = new Map(scenarios.map((sc) => [sc.id, []]));

  (gp.scenarioEdges || []).forEach((edge) => {
    if (!byId.has(edge.source) || !byId.has(edge.target)) return;
    indeg.set(edge.target, (indeg.get(edge.target) || 0) + 1);
    children.get(edge.source).push(edge.target);
  });

  const queue = scenarios
    .filter((sc) => (indeg.get(sc.id) || 0) === 0)
    .sort(sortByTitle)
    .map((sc) => sc.id);

  const ordered = [];
  while (queue.length) {
    const id = queue.shift();
    ordered.push(byId.get(id));
    for (const child of children.get(id) || []) {
      indeg.set(child, (indeg.get(child) || 0) - 1);
      if ((indeg.get(child) || 0) === 0) {
        queue.push(child);
        queue.sort((a, b) => sortByTitle(byId.get(a), byId.get(b)));
      }
    }
  }

  if (ordered.length !== scenarios.length) {
    const remaining = scenarios.filter((sc) => !ordered.find((o) => o.id === sc.id)).sort(sortByTitle);
    return [...ordered, ...remaining];
  }

  return ordered;
}

function orderSteps(scenario) {
  const steps = Object.values(scenario.steps || {});
  const byId = new Map(steps.map((st) => [st.id, st]));
  const indeg = new Map(steps.map((st) => [st.id, 0]));
  const children = new Map(steps.map((st) => [st.id, []]));

  (scenario.dependencies || []).forEach((edge) => {
    if (!byId.has(edge.fromStepId) || !byId.has(edge.toStepId)) return;
    indeg.set(edge.toStepId, (indeg.get(edge.toStepId) || 0) + 1);
    children.get(edge.fromStepId).push(edge.toStepId);
  });

  const ranks = new Map();
  const queue = steps
    .filter((st) => (indeg.get(st.id) || 0) === 0)
    .sort(sortByTitle)
    .map((st) => st.id);

  queue.forEach((id) => ranks.set(id, 0));
  const orderedIds = [];

  while (queue.length) {
    const id = queue.shift();
    orderedIds.push(id);
    const r = ranks.get(id) || 0;
    for (const child of children.get(id) || []) {
      ranks.set(child, Math.max(ranks.get(child) || 0, r + 1));
      indeg.set(child, (indeg.get(child) || 0) - 1);
      if ((indeg.get(child) || 0) === 0) {
        queue.push(child);
        queue.sort((a, b) => sortByTitle(byId.get(a), byId.get(b)));
      }
    }
  }

  if (orderedIds.length !== steps.length) {
    steps.forEach((st) => {
      if (!ranks.has(st.id)) ranks.set(st.id, 0);
    });
  }

  const rankGroups = new Map();
  steps.forEach((st) => {
    const rank = ranks.get(st.id) || 0;
    if (!rankGroups.has(rank)) rankGroups.set(rank, []);
    rankGroups.get(rank).push(st);
  });

  const orderedRanks = Array.from(rankGroups.keys()).sort((a, b) => a - b);
  const rows = [];
  orderedRanks.forEach((rank) => {
    const group = rankGroups.get(rank).sort(sortByTitle);
    const base = rank + 1;
    if (group.length === 1) {
      rows.push({ order: String(base), step: group[0] });
      return;
    }
    group.forEach((step, index) => {
      const suffix = String.fromCharCode(97 + index);
      rows.push({ order: `${base}.${suffix}`, step });
    });
  });

  return rows;
}

function buildGpRows(model, gpId) {
  const gp = model.goldenPaths?.[gpId];
  if (!gp) return [];

  const rows = [];
  rows.push([`Golden Path: ${gp.title || gp.id}`]);
  rows.push([`Description: ${gp.description || ""}`]);
  rows.push([]);
  rows.push(["Scenario Order", "Scenario", "Step Order", "Step Title", "Primary Actor", "Surface", "Description", "Inputs", "Outputs"]);

  const scenarios = orderScenarios(gp);
  scenarios.forEach((sc, index) => {
    const scenarioOrder = index + 1;
    const steps = orderSteps(sc);
    if (!steps.length) {
      rows.push([
        scenarioOrder,
        sc.title || sc.id,
        "",
        "",
        "",
        "",
        sc.description || "",
        "",
        ""
      ]);
      return;
    }
    steps.forEach(({ order, step }) => {
      rows.push([
        scenarioOrder,
        sc.title || sc.id,
        order,
        step.title || "",
        getActorLabel(model, step.primaryActorId),
        getSurfaceLabel(model, step.surfaceId),
        step.description || "",
        (step.inputs || []).join("; "),
        (step.outputs || []).join("; ")
      ]);
    });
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
      return { ok: false, error: extractGoogleErrorMessage(text) };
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
    throw new Error(`Failed to write sheet values: ${extractGoogleErrorMessage(text)}`);
  }
}

function extractGoogleErrorMessage(payload) {
  const raw = String(payload || "");
  try {
    const parsed = JSON.parse(raw);
    return parsed?.error?.message || raw;
  } catch {
    return raw;
  }
}

export async function POST(request) {
  try {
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
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to export" }, { status: 500 });
  }
}
