"use client";

import React, { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { Graph, layoutWithLanes } from "@/components/Graph";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { useNodesState, useEdgesState } from "@xyflow/react";

// --- Helper Components ---

function Markdown({ text }) {
  if (!text) return null;
  const raw = String(text).replace(/\r\n/g, "\n");
  const blocks = raw.split(/\n\n+/);

  return (
    <div className="markdown text-sm text-slate-700">
      {blocks.map((block, i) => {
        if (block.startsWith("#")) {
          const level = block.match(/^#+/)[0].length;
          const content = block.replace(/^#+\s*/, "");
          return (
            <div key={i} className="md-h" style={{ fontSize: level === 1 ? "1.1em" : "1em" }}>
              {parseInline(content)}
            </div>
          );
        }
        if (block.match(/^[*-] /m)) {
          const items = block.split(/\n/).map((line) => line.replace(/^[*-]\s*/, ""));
          return (
            <ul key={i} className="md-ul list-disc">
              {items.map((item, j) => (
                <li key={j}>{parseInline(item)}</li>
              ))}
            </ul>
          );
        }
        return (
          <div key={i} className="md-p">
            {parseInline(block)}
          </div>
        );
      })}
    </div>
  );
}

function parseInline(text) {
  if (!text) return "";
  let html = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Bold
  html = html.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  // Italic
  html = html.replace(/\*([^*]+?)\*/g, "<i>$1</i>");
  // Code
  html = html.replace(/`([^`]+)`/g, '<span class="md-code">$1</span>');
  // Link
  html = html.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    '<a href="$2" class="md-link" target="_blank" rel="noreferrer">$1</a>'
  );

  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function Card({ title, subtitle, children, actions }) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[20px] border border-slate-200/70 bg-white/85 shadow-[0_18px_40px_rgba(15,23,42,0.08)] backdrop-blur">
      <div className="border-b border-slate-200/70 px-4 py-3 flex justify-between items-start">
        <div>
            <div className="text-sm font-extrabold text-slate-900">{title}</div>
            {subtitle ? (
            <div className="mt-1.5 text-xs text-slate-500">{subtitle}</div>
            ) : null}
        </div>
        {actions && <div className="flex gap-1">{actions}</div>}
      </div>
      <div className="relative flex-1 overflow-hidden">{children}</div>
    </div>
  );
}

function listText(items, renderItem) {
  if (!items || !items.length) return <span className="text-slate-400">None yet.</span>;
  return (
    <div className="grid gap-1">
      {items.map((x, i) => (
        <div key={x?.id || i} className="text-sm text-slate-700">
          • {renderItem(x)}
        </div>
      ))}
    </div>
  );
}

function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(16).slice(2, 10).toUpperCase()}_${Date.now()}`;
}

// --- Text Processing Helpers ---

function normalizeLines(text) {
  return String(text || "").split(/\r?\n/g).map((s) => s.trim()).filter(Boolean);
}

function listToText(items) {
  if (!items || !items.length) return "";
  return items.join("\n");
}

function textToList(text) {
  return normalizeLines(text);
}

const resolveScenarioLibraryId = (model, scenarioId) => {
  if (!model || !scenarioId) return scenarioId;
  const scenarioIds = Object.keys(model.scenarios || {});
  return scenarioIds.find((id) => scenarioId === id || scenarioId.startsWith(`${id}_`)) || scenarioId;
};

export default function Page() {
  // --- Data Model State ---
  const [model, setModel] = useState(null);
  const [loading, setLoading] = useState(true);

  // --- UI State ---
  // View Selection
  const [leftTab, setLeftTab] = useState("gps"); // "gps" | "scenarios"
  const [activeView, setActiveView] = useState({ type: "none", id: null }); // { type: "gp"|"scenario", id: string }
  const [centerTab, setCenterTab] = useState("canvas"); // "canvas" | "flow"
  const [gpSearch, setGpSearch] = useState("");
  const [scenarioSearch, setScenarioSearch] = useState("");
  const [gpSort, setGpSort] = useState("name-asc");
  const [scenarioSort, setScenarioSort] = useState("name-asc");

  // Graph State (Managed here to sync with Model)
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  // Sub-Graph State (For Split View)
  const [subNodes, setSubNodes, onSubNodesChange] = useNodesState([]);
  const [subEdges, setSubEdges, onSubEdgesChange] = useEdgesState([]);

  // Filters (Flow View)
  const [flowSurface, setFlowSurface] = useState("all");
  const [flowActor, setFlowActor] = useState("all");

  // Selection
  const [selectedItemId, setSelectedItemId] = useState(null); // Node ID in main graph (GP or Scenario)
  const [selectedNodeIds, setSelectedNodeIds] = useState([]); // Multi-select via shift/cmd click
  
  // Split View Selection
  // When viewing a GP, if user clicks a Scenario Node, we want to "drill down" visually
  // but keep the GP view active.
  const [drillDownScenarioId, setDrillDownScenarioId] = useState(null); 
  const [subSelectedItemId, setSubSelectedItemId] = useState(null); // Node ID in split scenario graph
  const lastSelectionRef = useRef({ main: [], sub: [] });

  // Modals / Editing
  const [addOpen, setAddOpen] = useState(false);
  const [createGpOpen, setCreateGpOpen] = useState(false);
  const [newGpTitle, setNewGpTitle] = useState("");
  const [createScenarioOpen, setCreateScenarioOpen] = useState(false);
  const [newScenarioTitle, setNewScenarioTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [mermaidOpen, setMermaidOpen] = useState(false);
  const [mermaidCode, setMermaidCode] = useState("");
  const [googleAuth, setGoogleAuth] = useState({ authenticated: false, loading: true });
  const [googleSheets, setGoogleSheets] = useState([]);
  const [selectedSheetId, setSelectedSheetId] = useState("");
  const [selectedSheetName, setSelectedSheetName] = useState("");
  const [newSpreadsheetName, setNewSpreadsheetName] = useState("");
  const [exportStep, setExportStep] = useState(1);
  const [exportLoading, setExportLoading] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [pickerReady, setPickerReady] = useState(false);
  
  // Step/Entity Editing (Micro)
  const [editMode, setEditMode] = useState(false);
  const [dTitle, setDTitle] = useState("");
  const [dSurface, setDSurface] = useState("offchain");
  const [dActor, setDActor] = useState("engineering");
  const [dDescription, setDDescription] = useState("");
  const [dNotes, setDNotes] = useState("");
  const [dInputs, setDInputs] = useState("");
  const [dOutputs, setDOutputs] = useState("");

  // New Step Creation State
  const [newStepTitle, setNewStepTitle] = useState("");
  const [newStepSurface, setNewStepSurface] = useState("offchain");
  const [newStepActor, setNewStepActor] = useState("engineering");
  const [addStepMode, setAddStepMode] = useState("scratch"); // scratch | catalog
  const [catalogStepId, setCatalogStepId] = useState("");
  const [catalogSurfaceFilter, setCatalogSurfaceFilter] = useState("all");
  const [catalogActorFilter, setCatalogActorFilter] = useState("all");
  const [catalogSearch, setCatalogSearch] = useState("");

  // --- Initial Load & Migration ---

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res = await fetch("/api/data");
        const data = await res.json();
        
        // Ensure scenarios collection exists
        if (!data.scenarios) {
            data.scenarios = {};
            if (data.goldenPaths) {
                Object.values(data.goldenPaths).forEach(gp => {
                    if (gp.changes) {
                        Object.values(gp.changes).forEach(chg => {
                            data.scenarios[chg.id] = chg;
                        });
                    }
                });
            }
        }
        setModel(data);
        
        // Default view
        const firstGpId = Object.keys(data.goldenPaths || {})[0];
        if (firstGpId) {
            setActiveView({ type: 'gp', id: firstGpId });
        }
      } catch (e) {
        console.error("Failed to load", e);
      }
      setLoading(false);
    })().catch((e) => console.error(e));
  }, []);

  // --- Helpers ---
  
  const surfaces = useMemo(() => Object.values(model?.catalogs?.surfaces || {}).map(s => ({ id: s.id, label: s.label || s.name || s.id })), [model]);
  const actors = useMemo(() => Object.values(model?.catalogs?.actors || {}).map(a => ({ id: a.id, label: a.label || a.name || a.id, allowedSurfaceIds: a.allowedSurfaceIds })), [model]);
  
  const getSurfaceLabel = useCallback((id) => model?.catalogs?.surfaces?.[id]?.label || model?.catalogs?.surfaces?.[id]?.name || id, [model]);
  const getActorLabel = useCallback((id) => model?.catalogs?.actors?.[id]?.label || model?.catalogs?.actors?.[id]?.name || id, [model]);
  const actorColorMap = useMemo(() => ({
    governance_lead: { badge: "border-emerald-200 bg-emerald-50 text-emerald-700", text: "text-emerald-700" },
    council_member: { badge: "border-blue-200 bg-blue-50 text-blue-700", text: "text-blue-700" },
    ta_member: { badge: "border-indigo-200 bg-indigo-50 text-indigo-700", text: "text-indigo-700" },
    governance_orchestrator: { badge: "border-amber-200 bg-amber-50 text-amber-700", text: "text-amber-700" },
    operator: { badge: "border-slate-200 bg-slate-50 text-slate-700", text: "text-slate-700" },
    qa: { badge: "border-violet-200 bg-violet-50 text-violet-700", text: "text-violet-700" },
    fno: { badge: "border-rose-200 bg-rose-50 text-rose-700", text: "text-rose-700" },
    engineering: { badge: "border-teal-200 bg-teal-50 text-teal-700", text: "text-teal-700" },
    security: { badge: "border-red-200 bg-red-50 text-red-700", text: "text-red-700" },
    authorized_caller: { badge: "border-cyan-200 bg-cyan-50 text-cyan-700", text: "text-cyan-700" },
    anyone: { badge: "border-neutral-200 bg-neutral-50 text-neutral-700", text: "text-neutral-700" },
    default: { badge: "border-slate-200 bg-slate-50 text-slate-700", text: "text-slate-700" }
  }), []);
  const getActorBadgeClass = useCallback((id) => (actorColorMap[id] || actorColorMap.default).badge, [actorColorMap]);
  const getActorTextClass = useCallback((id) => (actorColorMap[id] || actorColorMap.default).text, [actorColorMap]);
  const getAllowedActorIds = useCallback((step) => {
    if (!step) return [];
    if (Array.isArray(step.allowedActorIds) && step.allowedActorIds.length) return step.allowedActorIds;
    return step.primaryActorId ? [step.primaryActorId] : [];
  }, []);
  const catalogSteps = useMemo(() => {
    const steps = Object.values(model?.catalogs?.stepCatalog?.steps || {});
    return steps.sort((a, b) => (a?.title || "").localeCompare(b?.title || ""));
  }, [model]);
  const selectedCatalogStep = useMemo(() => {
    if (!catalogStepId) return null;
    return catalogSteps.find((step) => step.id === catalogStepId) || null;
  }, [catalogSteps, catalogStepId]);
  const filteredCatalogSteps = useMemo(() => {
    return catalogSteps.filter((step) => {
      const search = catalogSearch.trim().toLowerCase();
      if (search) {
        const actorLabels = getAllowedActorIds(step).map((id) => getActorLabel(id)).join(" ");
        const hay = `${step.title || ""} ${actorLabels} ${getSurfaceLabel(step.surfaceId)}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (catalogSurfaceFilter !== "all" && step.surfaceId !== catalogSurfaceFilter) return false;
      if (catalogActorFilter !== "all" && !getAllowedActorIds(step).includes(catalogActorFilter)) return false;
      return true;
    });
  }, [catalogSteps, catalogSurfaceFilter, catalogActorFilter, catalogSearch, getActorLabel, getSurfaceLabel, getAllowedActorIds]);

  const STEP_NODE_W = 260;
  const STEP_NODE_H = 92;
  const GROUP_PAD = 16;
  const GROUP_TOP_PAD = 36;

  const actorOptionsForSurface = (surfaceId) => {
    return actors.filter(a => {
        const allowed = a.allowedSurfaceIds;
        if (!allowed || !Array.isArray(allowed) || allowed.length === 0) return true;
        return allowed.includes(surfaceId);
    });
  };
  const actorOptionsForStep = useCallback((step, surfaceId) => {
    const base = actorOptionsForSurface(surfaceId);
    const allowedIds = getAllowedActorIds(step);
    if (!allowedIds.length) return base;
    return base.filter((a) => allowedIds.includes(a.id));
  }, [actorOptionsForSurface, getAllowedActorIds]);

  const resolveCatalogStep = useCallback((step) => {
    if (!step || !model?.catalogs?.stepCatalog?.steps) return null;
    const key = step.templateId || step.catalogStepId;
    if (!key) return null;
    const resolvedKey = key.startsWith("cat_") ? key : `cat_${key.replace(/-/g, "_")}`;
    return model.catalogs.stepCatalog.steps[resolvedKey] || null;
  }, [model]);

  const persist = useCallback(async (nextModel) => {
    setModel(nextModel);
    await fetch("/api/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(nextModel)
    });
  }, []);

  const handleToggleGroup = useCallback(async (groupId) => {
    if (activeView.type !== 'scenario') return;
    const next = structuredClone(model);
    const sc = next.scenarios?.[activeView.id] || Object.values(next.goldenPaths).flatMap(gp => Object.values(gp.changes||{})).find(c => c.id === activeView.id);
    if (!sc?.groups) return;
    const target = sc.groups.find((g) => g.id === groupId);
    if (!target) return;
    const nextCollapsed = !target.collapsed;
    target.collapsed = nextCollapsed;
    if (nextCollapsed && Array.isArray(target.stepIds)) {
        setSelectedNodeIds((prev) => prev.filter((id) => !target.stepIds.includes(id)));
        if (target.stepIds.includes(selectedItemId)) setSelectedItemId(null);
    }
    await persist(next);
  }, [activeView, model, persist, selectedItemId, setSelectedNodeIds]);

  const handleUngroup = useCallback(async (groupId) => {
    if (activeView.type !== 'scenario') return;
    const next = structuredClone(model);
    const sc = next.scenarios?.[activeView.id] || Object.values(next.goldenPaths).flatMap(gp => Object.values(gp.changes||{})).find(c => c.id === activeView.id);
    if (!sc?.groups) return;
    sc.groups = sc.groups.filter((g) => g.id !== groupId);
    await persist(next);
  }, [activeView, model, persist]);

  const matchesQuery = (item, query) => {
    const raw = String(query || "").trim().toLowerCase();
    if (!raw) return true;
    const hay = `${item?.title || ""} ${item?.description || ""}`.toLowerCase();
    const tokens = raw.split(/\s+/).filter(Boolean);
    return tokens.every((t) => hay.includes(t));
  };

  const sortByName = (dir) => (a, b) => {
    const ta = (a?.title || "").toLowerCase();
    const tb = (b?.title || "").toLowerCase();
    const cmp = ta.localeCompare(tb);
    return dir === "desc" ? -cmp : cmp;
  };

  // --- Active Object Resolution ---
  const activeObject = useMemo(() => {
    if (!model) return null;
    if (activeView.type === 'gp') return model.goldenPaths[activeView.id];
    if (activeView.type === 'scenario') return model.scenarios?.[activeView.id] || Object.values(model.goldenPaths).flatMap(gp => Object.values(gp.changes||{})).find(c => c.id === activeView.id);
    return null;
  }, [model, activeView]);

  // --- Graph Data Prep (Main View) ---

  useEffect(() => {
    if (!model) return;

    let rawNodes = [];
    let rawEdges = [];
    let layoutOptions = {};

    if (activeView.type === 'gp') {
        const gp = model.goldenPaths[activeView.id];
        if (gp) {
            const scenarios = gp.changes ? Object.values(gp.changes) : [];
            rawNodes = scenarios.map((sc) => ({
                id: sc.id,
                type: 'stepNode',
                data: {
                    title: sc.title || "Untitled Scenario",
                    actorLabel: "Scenario",
                    actorIconName: "scenario",
                    actorBadgeClass: "border-purple-200 bg-purple-50 text-purple-700",
                    surfaceLabel: "Golden Path Node"
                },
                position: { x: 0, y: 0 }
            }));
            rawEdges = gp.scenarioEdges || [];
            layoutOptions = { getGroup: () => 'main', getGroupLabel: () => 'Workflow Sequence' };
        }
    } else if (activeView.type === 'scenario') {
        const scenario = activeObject;
        if (scenario) {
            const groups = Array.isArray(scenario.groups) ? scenario.groups : [];
            const steps = scenario.steps || {};
            const deps = scenario.dependencies || [];
            rawNodes = Object.values(steps).map(s => ({
                id: s.id,
                type: 'stepNode',
                data: {
                    title: s.title,
                    surfaceId: s.surfaceId,
                    surfaceLabel: getSurfaceLabel(s.surfaceId),
                    actorLabel: getActorLabel(s.primaryActorId),
                    actorBadgeClass: getActorBadgeClass(s.primaryActorId)
                },
                position: { x: 0, y: 0 }
            }));
            rawEdges = deps.map(d => ({
                id: d.id,
                source: d.fromStepId,
                target: d.toStepId,
                type: 'default'
            }));
            layoutOptions = { getGroup: (n) => n.data.surfaceId, getGroupLabel: (id) => getSurfaceLabel(id) };

            const layouted = layoutWithLanes(rawNodes, rawEdges, layoutOptions);
            const byId = new Map(layouted.map((n) => [n.id, n]));
            const collapsedStepIds = new Set();
            groups.forEach((g) => {
                if (g?.collapsed && Array.isArray(g.stepIds)) {
                    g.stepIds.forEach((id) => collapsedStepIds.add(id));
                }
            });
            const visibleSteps = layouted.filter((n) => !collapsedStepIds.has(n.id));
            const visibleEdges = rawEdges.filter((e) => !collapsedStepIds.has(e.source) && !collapsedStepIds.has(e.target));

            const groupNodes = groups.map((g) => {
                const ids = Array.isArray(g.stepIds) ? g.stepIds : [];
                const nodesForGroup = ids.map((id) => byId.get(id)).filter(Boolean);
                if (!nodesForGroup.length) return null;
                const minX = Math.min(...nodesForGroup.map((n) => n.position.x));
                const maxX = Math.max(...nodesForGroup.map((n) => n.position.x));
                const minY = Math.min(...nodesForGroup.map((n) => n.position.y));
                const maxY = Math.max(...nodesForGroup.map((n) => n.position.y));
                const collapsed = Boolean(g.collapsed);
                const width = collapsed ? STEP_NODE_W : (maxX - minX) + STEP_NODE_W + GROUP_PAD * 2;
                const height = collapsed ? STEP_NODE_H : (maxY - minY) + STEP_NODE_H + GROUP_PAD * 2 + GROUP_TOP_PAD;
                return {
                    id: `group_${g.id}`,
                    type: 'groupNode',
                    data: {
                        title: g.title || "Group",
                        count: ids.length,
                        collapsed,
                        onToggle: () => handleToggleGroup(g.id)
                    },
                    position: { x: collapsed ? minX : minX - GROUP_PAD, y: collapsed ? minY : minY - GROUP_PAD - GROUP_TOP_PAD },
                    draggable: false,
                    selectable: true,
                    connectable: false,
                    style: { width, height, zIndex: 5 }
                };
            }).filter(Boolean);

            const groupEdges = [];
            const groupNodeById = new Map(groupNodes.map((n) => [n.id.replace(/^group_/, ""), n.id]));
            groups.forEach((g) => {
                if (!g?.collapsed) return;
                const ids = Array.isArray(g.stepIds) ? g.stepIds : [];
                const idSet = new Set(ids);
                const groupNodeId = groupNodeById.get(g.id);
                if (!groupNodeId) return;
                rawEdges.forEach((e) => {
                    const inSource = idSet.has(e.source);
                    const inTarget = idSet.has(e.target);
                    if (inSource && !inTarget) {
                        groupEdges.push({
                            id: `ge_${g.id}_${e.id}_out`,
                            source: groupNodeId,
                            target: e.target,
                            type: 'default'
                        });
                    }
                    if (inTarget && !inSource) {
                        groupEdges.push({
                            id: `ge_${g.id}_${e.id}_in`,
                            source: e.source,
                            target: groupNodeId,
                            type: 'default'
                        });
                    }
                });
            });

            setNodes([...groupNodes, ...visibleSteps]);
            setEdges([...visibleEdges, ...groupEdges]);
            return;
        }
    }

    const layouted = layoutWithLanes(rawNodes, rawEdges, layoutOptions);
    setNodes(layouted);
    setEdges(rawEdges);
  }, [model, activeView, activeObject, getSurfaceLabel, getActorLabel, getActorBadgeClass, setNodes, setEdges, handleToggleGroup, STEP_NODE_W, STEP_NODE_H, GROUP_PAD]);


  const drillScenario = useMemo(() => {
      if (activeView.type !== "gp" || !drillDownScenarioId || !model) return null;
      const libId = resolveScenarioLibraryId(model, drillDownScenarioId);
      return model.scenarios?.[libId] || model.goldenPaths?.[activeView.id]?.changes?.[drillDownScenarioId] || null;
  }, [activeView, drillDownScenarioId, model]);

  // --- Split View Graph Logic ---
  // When drillDownScenarioId is active, we render the scenario graph in a second pane
  useEffect(() => {
      if (activeView.type === 'gp' && drillDownScenarioId && model) {
          if (drillScenario) {
              const steps = drillScenario.steps || {};
              const deps = drillScenario.dependencies || [];
              const rawNodes = Object.values(steps).map(s => ({
                id: s.id,
                type: 'stepNode',
                data: {
                    title: s.title,
                    surfaceId: s.surfaceId,
                    surfaceLabel: getSurfaceLabel(s.surfaceId),
                    actorLabel: getActorLabel(s.primaryActorId),
                    actorBadgeClass: getActorBadgeClass(s.primaryActorId)
                },
                position: { x: 0, y: 0 }
            }));
            const rawEdges = deps.map(d => ({
                id: d.id,
                source: d.fromStepId,
                target: d.toStepId,
                type: 'default'
            }));
            
            const layoutOptions = { getGroup: (n) => n.data.surfaceId, getGroupLabel: (id) => getSurfaceLabel(id) };
            const layouted = layoutWithLanes(rawNodes, rawEdges, layoutOptions);
            setSubNodes(layouted);
            setSubEdges(rawEdges);
          } else {
              setSubNodes([]);
              setSubEdges([]);
          }
      }
  }, [activeView, drillDownScenarioId, model, drillScenario, getSurfaceLabel, getActorLabel, getActorBadgeClass, setSubNodes, setSubEdges]);


  // --- Flow Graph Logic (Rank Calculation) ---

  const flowGraph = useMemo(() => {
    if (activeView.type !== 'scenario' || !activeObject) return null;

    const steps = activeObject.steps || {};
    const deps = activeObject.dependencies || [];
    const stepIds = Object.keys(steps);

    const byTitle = (a, b) => {
        const ta = (steps[a]?.title || a).toLowerCase();
        const tb = (steps[b]?.title || b).toLowerCase();
        return ta.localeCompare(tb);
    };

    const parents = new Map(stepIds.map((id) => [id, []]));
    const children = new Map(stepIds.map((id) => [id, []]));
    const indeg = new Map(stepIds.map((id) => [id, 0]));
    const rank = new Map(stepIds.map((id) => [id, 0]));

    for (const d of deps) {
        const from = d?.fromStepId;
        const to = d?.toStepId;
        if (!from || !to) continue;
        if (!parents.has(to) || !children.has(from)) continue;
        parents.get(to).push(from);
        children.get(from).push(to);
        indeg.set(to, (indeg.get(to) || 0) + 1);
    }

    const queue = stepIds.filter((id) => (indeg.get(id) || 0) === 0).sort(byTitle);
    const order = [];

    while (queue.length) {
        const id = queue.shift();
        order.push(id);
        const r = rank.get(id) || 0;
        for (const nxt of children.get(id) || []) {
            rank.set(nxt, Math.max(rank.get(nxt) || 0, r + 1));
            indeg.set(nxt, (indeg.get(nxt) || 0) - 1);
            if ((indeg.get(nxt) || 0) === 0) {
                queue.push(nxt);
                queue.sort(byTitle);
            }
        }
    }
    
    // Cycle fallback
    if (order.length !== stepIds.length) {
        const seen = new Set(order);
        const remaining = stepIds.filter((id) => !seen.has(id)).sort(byTitle);
        order.push(...remaining);
    }

    return { order, rank, parents, children };
  }, [activeObject, activeView]);

  const flowFilteredIds = useMemo(() => {
    if (!flowGraph || !activeObject) return [];
    const steps = activeObject.steps || {};
    return flowGraph.order.filter((id) => {
      const s = steps[id];
      if (!s) return false;
      if (flowSurface !== "all" && s.surfaceId !== flowSurface) return false;
      if (flowActor !== "all" && s.primaryActorId !== flowActor) return false;
      return true;
    });
  }, [flowGraph, activeObject, flowSurface, flowActor]);


  // --- Actions ---

  const handleCreateGoldenPath = async () => {
    if (!newGpTitle.trim()) return;
    const id = `gp_${Date.now()}`;
    const next = structuredClone(model);
    next.goldenPaths = next.goldenPaths || {};
    next.goldenPaths[id] = { id, title: newGpTitle, changes: {}, scenarioEdges: [] };
    await persist(next);
    setCreateGpOpen(false);
    setNewGpTitle("");
    setActiveView({ type: 'gp', id });
    setLeftTab('scenarios');
  };

  const handleCreateScenario = async () => {
    if (!newScenarioTitle.trim()) return;
    const id = `sc_${Date.now()}`;
    const next = structuredClone(model);
    next.scenarios = next.scenarios || {};
    next.scenarios[id] = { id, title: newScenarioTitle, steps: {}, dependencies: [] };
    await persist(next);
    setCreateScenarioOpen(false);
    setNewScenarioTitle("");
    setActiveView({ type: 'scenario', id });
  };

  const handleDeleteItem = async (type, id) => {
      if (!window.confirm("Are you sure you want to delete this item?")) return;
      
      const next = structuredClone(model);
      if (type === 'gp') {
          delete next.goldenPaths[id];
          if (activeView.type === 'gp' && activeView.id === id) {
              setActiveView({ type: 'none', id: null });
          }
      } else if (type === 'scenario') {
          delete next.scenarios[id];
          if (activeView.type === 'scenario' && activeView.id === id) {
              setActiveView({ type: 'none', id: null });
          }
      }
      await persist(next);
  };

  const handleDropScenario = async (e) => {
    e.preventDefault();
    if (activeView.type !== 'gp') return;
    const scenarioId = e.dataTransfer.getData("scenarioId");
    if (!scenarioId) return;
    const sourceScenario = model.scenarios[scenarioId];
    if (!sourceScenario) return;
    const instanceId = `${scenarioId}_${Date.now()}`; 
    const clone = structuredClone(sourceScenario);
    clone.id = instanceId;
    clone.title = `${sourceScenario.title} (Copy)`;
    const next = structuredClone(model);
    next.goldenPaths[activeView.id].changes = next.goldenPaths[activeView.id].changes || {};
    next.goldenPaths[activeView.id].changes[instanceId] = clone;
    await persist(next);
  };

  const handleConnect = useCallback(async (params) => {
    if (!params.source || !params.target) return;
    const next = structuredClone(model);
    const newEdge = { id: `e_${Date.now()}`, source: params.source, target: params.target, type: 'dependsOn' };
    if (activeView.type === 'gp') {
        const gp = next.goldenPaths[activeView.id];
        gp.scenarioEdges = gp.scenarioEdges || [];
        gp.scenarioEdges.push(newEdge);
    } else {
        const sc = next.scenarios?.[activeView.id] || Object.values(next.goldenPaths).flatMap(gp => Object.values(gp.changes||{})).find(c => c.id === activeView.id);
        if (sc) {
            sc.dependencies = sc.dependencies || [];
            newEdge.fromStepId = params.source;
            newEdge.toStepId = params.target;
            sc.dependencies.push(newEdge);
        }
    }
    await persist(next);
  }, [activeView, model]);

  const handleDeleteNode = useCallback(async (nodeId) => {
    const next = structuredClone(model);
    if (activeView.type === 'gp') {
        const gp = next.goldenPaths[activeView.id];
        if (gp.changes && gp.changes[nodeId]) delete gp.changes[nodeId];
        gp.scenarioEdges = (gp.scenarioEdges || []).filter(e => e.source !== nodeId && e.target !== nodeId);
        if (drillDownScenarioId === nodeId) {
            setDrillDownScenarioId(null);
            setSubSelectedItemId(null);
        }
    } else {
        const sc = next.scenarios?.[activeView.id] || Object.values(next.goldenPaths).flatMap(gp => Object.values(gp.changes || {})).find(c => c.id === activeView.id);
        if (sc && sc.steps[nodeId]) {
            delete sc.steps[nodeId];
            sc.dependencies = (sc.dependencies || []).filter(d => d.fromStepId !== nodeId && d.toStepId !== nodeId);
        }
    }
    await persist(next);
    setSelectedItemId(null);
  }, [activeView, model, drillDownScenarioId]);

  const handleDeleteEdge = useCallback(async (edgeId) => {
      const next = structuredClone(model);
      if (activeView.type === 'gp') {
          const gp = next.goldenPaths[activeView.id];
          gp.scenarioEdges = (gp.scenarioEdges || []).filter(e => e.id !== edgeId);
      } else {
           const targetSc = next.scenarios?.[activeView.id] || Object.values(next.goldenPaths).flatMap(gp => Object.values(gp.changes || {})).find(c => c.id === activeView.id);
           if (targetSc) {
               targetSc.dependencies = (targetSc.dependencies || []).filter(d => d.id !== edgeId);
           }
      }
      await persist(next);
  }, [activeView, model]);

  const handleSubConnect = useCallback(async (params) => {
    if (!params.source || !params.target) return;
    if (activeView.type !== 'gp' || !drillDownScenarioId) return;
    const next = structuredClone(model);
    const libId = resolveScenarioLibraryId(next, drillDownScenarioId);
    const gp = next.goldenPaths[activeView.id];
    const scenarioInstance = next.scenarios?.[libId] || gp?.changes?.[drillDownScenarioId];
    if (!scenarioInstance) return;
    const newEdge = { id: `e_${Date.now()}`, fromStepId: params.source, toStepId: params.target, type: 'dependsOn' };
    scenarioInstance.dependencies = scenarioInstance.dependencies || [];
    scenarioInstance.dependencies.push(newEdge);
    await persist(next);
  }, [activeView, model, drillDownScenarioId]);

  const handleSubDeleteNode = useCallback(async (nodeId) => {
    if (activeView.type !== 'gp' || !drillDownScenarioId) return;
    const next = structuredClone(model);
    const libId = resolveScenarioLibraryId(next, drillDownScenarioId);
    const gp = next.goldenPaths[activeView.id];
    const scenarioInstance = next.scenarios?.[libId] || gp?.changes?.[drillDownScenarioId];
    if (!scenarioInstance || !scenarioInstance.steps?.[nodeId]) return;
    delete scenarioInstance.steps[nodeId];
    scenarioInstance.dependencies = (scenarioInstance.dependencies || []).filter(d => d.fromStepId !== nodeId && d.toStepId !== nodeId);
    await persist(next);
    setSubSelectedItemId(null);
  }, [activeView, model, drillDownScenarioId]);

  const handleSubDeleteEdge = useCallback(async (edgeId) => {
    if (activeView.type !== 'gp' || !drillDownScenarioId) return;
    const next = structuredClone(model);
    const libId = resolveScenarioLibraryId(next, drillDownScenarioId);
    const gp = next.goldenPaths[activeView.id];
    const scenarioInstance = next.scenarios?.[libId] || gp?.changes?.[drillDownScenarioId];
    if (!scenarioInstance) return;
    scenarioInstance.dependencies = (scenarioInstance.dependencies || []).filter(d => d.id !== edgeId);
    await persist(next);
  }, [activeView, model, drillDownScenarioId]);

  const handleAddStep = async () => {
      if (activeView.type !== 'scenario') return;
      const id = `s_${Math.random().toString(16).slice(2, 10).toUpperCase()}`;
      const next = structuredClone(model);
      const targetSc = next.scenarios?.[activeView.id] || Object.values(next.goldenPaths).flatMap(gp => Object.values(gp.changes || {})).find(c => c.id === activeView.id);
      if (!targetSc) return;
      if (addStepMode === "catalog") {
        const catalogStep = catalogSteps.find((step) => step.id === catalogStepId);
        if (!catalogStep) return;
        const allowedActorIds = getAllowedActorIds(catalogStep);
        const resolvedActorId = newStepActor || allowedActorIds[0] || catalogStep.primaryActorId;
        targetSc.steps[id] = {
          id,
          title: catalogStep.title || "New Step",
          surfaceId: catalogStep.surfaceId || newStepSurface,
          primaryActorId: resolvedActorId || "engineering",
          description: catalogStep.description || "",
          notes: catalogStep.notes || "",
          inputs: structuredClone(catalogStep.inputs || []),
          outputs: structuredClone(catalogStep.outputs || []),
          catalogStepId: catalogStep.catalogStepId || catalogStep.id,
          templateId: catalogStep.id,
          isCatalogReference: false
        };
      } else {
        targetSc.steps[id] = {
          id,
          title: newStepTitle || "New Step",
          surfaceId: newStepSurface,
          primaryActorId: newStepActor,
          description: "",
          notes: "",
          inputs: [],
          outputs: []
        };
      }
      await persist(next);
      setAddOpen(false);
      setNewStepTitle("");
      setCatalogStepId("");
  };

  const deleteSelectedStep = async () => {
      if (selectedItemId) await handleDeleteNode(selectedItemId);
      if (subSelectedItemId) await handleSubDeleteNode(subSelectedItemId);
  };

  const openExportModal = () => {
    setExportStep(1);
    setExportOpen(true);
  };

  const openMermaidModal = () => {
    let code = "";
    if (activeView.type !== "scenario") return;
    code = buildMermaidForScenario(activeObject);
    setMermaidCode(code);
    setMermaidOpen(true);
  };

  const handleDownloadMermaid = () => {
    if (!mermaidCode) return;
    const blob = new Blob([mermaidCode], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "graph.mmd";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (!exportOpen) return;
    let cancelled = false;
    (async () => {
      setGoogleAuth({ authenticated: false, loading: true });
      const res = await fetch("/api/google/status");
      const data = await res.json();
      if (cancelled) return;
      setGoogleAuth({ authenticated: Boolean(data.authenticated), loading: false });
    })();
    return () => { cancelled = true; };
  }, [exportOpen, selectedSheetId]);

  useEffect(() => {
    if (!exportOpen) return;
    if (selectedSheetId) setExportStep(2);
  }, [exportOpen, selectedSheetId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("export")) return;
    if (!exportOpen) setExportOpen(true);
    url.searchParams.delete("export");
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  }, [exportOpen]);

  useEffect(() => {
    if (!exportOpen || !googleAuth.authenticated) return;
    if (pickerReady) return;
    if (typeof window === "undefined") return;
    if (window.gapi) {
      window.gapi.load("picker", { callback: () => setPickerReady(true) });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://apis.google.com/js/api.js";
    script.async = true;
    script.onload = () => window.gapi.load("picker", { callback: () => setPickerReady(true) });
    document.body.appendChild(script);
  }, [exportOpen, googleAuth.authenticated, pickerReady]);

  const handleGoogleSignIn = () => {
    const url = new URL(window.location.href);
    url.searchParams.set("export", "1");
    const returnTo = `${url.pathname}${url.search}`;
    window.location.href = `/api/google/auth?returnTo=${encodeURIComponent(returnTo)}`;
  };

  const handleExportGp = async () => {
    if (activeView.type !== "gp" || !activeView.id || !selectedSheetId) return;
    setExportLoading(true);
    try {
      const res = await fetch("/api/google/export-gp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ gpId: activeView.id, spreadsheetId: selectedSheetId })
      });
      if (!res.ok) {
        let message = "Export failed.";
        try {
          const data = await res.json();
          if (data?.error) {
            if (typeof data.error === "string") {
              try {
                const parsed = JSON.parse(data.error);
                message = parsed?.error?.message || data.error;
              } catch {
                message = data.error;
              }
            } else {
              message = data.error?.message || message;
            }
          }
        } catch {
          const text = await res.text();
          if (text) message = text;
        }
        alert(message);
        return;
      }
      const data = await res.json();
      alert(`Exported to sheet tab: ${data.sheetTitle}`);
    } finally {
      setExportLoading(false);
    }
  };

  const handleCreateSpreadsheet = async () => {
    if (activeView.type !== "gp" || !activeView.id) return;
    const titleBase = activeObject?.title || activeView.id;
    const fallback = `GP - ${titleBase} - ${new Date().toISOString().slice(0, 10)}`;
    const title = newSpreadsheetName.trim() || fallback;
    setCreateLoading(true);
    try {
      const res = await fetch("/api/google/create-sheet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title })
      });
      if (!res.ok) {
        const text = await res.text();
        alert(`Create failed: ${text}`);
        return;
      }
      const data = await res.json();
      setSelectedSheetId(data.spreadsheetId);
      setSelectedSheetName(data.title || title);
      setNewSpreadsheetName("");
      setGoogleSheets((prev) => [{ id: data.spreadsheetId, name: data.title || title }, ...prev]);
    } finally {
      setCreateLoading(false);
    }
  };

  const handleOpenPicker = async () => {
    if (!googleApiKey) {
      alert("Missing NEXT_PUBLIC_GOOGLE_API_KEY");
      return;
    }
    if (!pickerReady || !window.google?.picker) {
      alert("Google Picker not ready yet.");
      return;
    }
    const tokenRes = await fetch("/api/google/picker-token");
    if (!tokenRes.ok) {
      alert("Not authenticated with Google.");
      return;
    }
    const tokenData = await tokenRes.json();
    const view = new window.google.picker.View(window.google.picker.ViewId.SPREADSHEETS);
    const picker = new window.google.picker.PickerBuilder()
      .setDeveloperKey(googleApiKey)
      .setOAuthToken(tokenData.accessToken)
      .addView(view)
      .setCallback((data) => {
        if (data.action === window.google.picker.Action.PICKED && data.docs?.length) {
          const doc = data.docs[0];
          setSelectedSheetId(doc.id);
          setSelectedSheetName(doc.name || "");
          setGoogleSheets((prev) => {
            if (prev.some((f) => f.id === doc.id)) return prev;
            return [{ id: doc.id, name: doc.name }, ...prev];
          });
        }
      })
      .build();
    picker.setVisible(true);
  };

  
  // --- Detail View Data Handling ---

  // Determine which data object to show in details
  const currentDetailsObject = useMemo(() => {
      if (activeView.type === 'gp' && drillDownScenarioId && subSelectedItemId) {
          return drillScenario?.steps?.[subSelectedItemId];
      }
      if (selectedItemId) {
          // A node is selected (Scenario Instance OR Step)
          if (activeView.type === 'gp') return activeObject?.changes?.[selectedItemId];
          if (activeView.type === 'scenario') return activeObject?.steps?.[selectedItemId];
      } else {
          // Nothing selected, show Top Level (GP or Scenario)
          // If we are in Drill Down mode, show the drill down scenario? 
          // Probably better to let user click the header or something.
          // For now, if drillDownScenarioId is active but selectedItemId is null, show the drill down scenario details
          if (activeView.type === 'gp' && drillDownScenarioId) {
              return drillScenario;
          }
          return activeObject;
      }
      return null;
  }, [selectedItemId, activeObject, activeView, drillDownScenarioId, subSelectedItemId, drillScenario]);

  // Is the current detail object a "Step" (meaning it has surface/actor/criteria)?
  const isStepDetails = useMemo(() => {
      if (activeView.type === 'scenario' && selectedItemId) return true;
      if (activeView.type === 'gp' && drillDownScenarioId && subSelectedItemId) return true;
      return false;
  }, [activeView, selectedItemId, drillDownScenarioId, subSelectedItemId]);
  const isCatalogReference = Boolean(currentDetailsObject?.isCatalogReference);
  const stepActorOptions = useMemo(() => {
      if (!isStepDetails) return actorOptionsForSurface(dSurface);
      const catalogStep = resolveCatalogStep(currentDetailsObject);
      if (!catalogStep) return actorOptionsForSurface(dSurface);
      return actorOptionsForStep(catalogStep, dSurface);
  }, [isStepDetails, currentDetailsObject, dSurface, actorOptionsForSurface, actorOptionsForStep, resolveCatalogStep]);
  const catalogActorOptions = useMemo(() => {
    if (!selectedCatalogStep) return actorOptionsForSurface(newStepSurface);
    const surfaceId = selectedCatalogStep.surfaceId || newStepSurface;
    return actorOptionsForStep(selectedCatalogStep, surfaceId);
  }, [selectedCatalogStep, newStepSurface, actorOptionsForSurface, actorOptionsForStep]);

  const sanitizeMermaidId = useCallback((value) => {
    const safe = String(value || "")
      .replace(/[^a-zA-Z0-9_]/g, "_")
      .replace(/^_+/, "");
    return safe ? `n_${safe}` : "n_node";
  }, []);

  const buildMermaidForGp = useCallback((gp) => {
    if (!gp) return "";
    const edges = gp.scenarioEdges || [];
    const scenarios = Object.values(gp.changes || {});
    const scenarioMap = new Map();
    const lines = [
      "%%{init: {\"flowchart\": {\"defaultRenderer\": \"elk\", \"nodeSpacing\": 30, \"rankSpacing\": 50}}}%%",
      "flowchart LR"
    ];
    const resolveScenarioRef = (scenario) => {
      if (!scenario) return scenario;
      if (model?.scenarios?.[scenario.id]) return model.scenarios[scenario.id];
      const baseId = scenario.id ? scenario.id.replace(/_\\d+$/, "") : "";
      if (baseId && model?.scenarios?.[baseId]) return model.scenarios[baseId];
      if (scenario.title) {
        const normalizedTitle = scenario.title.replace(/\s*\\(Copy\\)\\s*/i, "").trim();
        const match = Object.values(model?.scenarios || {}).find((item) => {
          if (!item?.title) return false;
          return item.title.replace(/\s*\\(Copy\\)\\s*/i, "").trim() === normalizedTitle;
        });
        if (match) return match;
      }
      return scenario;
    };
    scenarios.forEach((sc) => {
      const scenarioRef = resolveScenarioRef(sc);
      const scId = sanitizeMermaidId(sc.id);
      const steps = Object.values(scenarioRef.steps || {}).sort((a, b) => (a.id || "").localeCompare(b.id || ""));
      const stepIdMap = new Map();
      steps.forEach((st, index) => {
        stepIdMap.set(st.id, sanitizeMermaidId(`sc_${sc.id}_s_${index + 1}`));
      });
      const entryAnchorId = sanitizeMermaidId(`sc_${sc.id}_entry_anchor`);
      const exitAnchorId = sanitizeMermaidId(`sc_${sc.id}_exit_anchor`);
      const depEdges = scenarioRef.dependencies || [];
      const orderedFallbackEdges = steps.length > 1 ? steps.slice(0, -1).map((step, index) => ({
        fromStepId: step.id,
        toStepId: steps[index + 1].id
      })) : [];
      const effectiveEdges = depEdges.length ? depEdges : orderedFallbackEdges;
      const inDegree = new Map();
      const outDegree = new Map();
      steps.forEach((st) => {
        inDegree.set(st.id, 0);
        outDegree.set(st.id, 0);
      });
      effectiveEdges.forEach((edge) => {
        if (inDegree.has(edge.toStepId)) inDegree.set(edge.toStepId, inDegree.get(edge.toStepId) + 1);
        if (outDegree.has(edge.fromStepId)) outDegree.set(edge.fromStepId, outDegree.get(edge.fromStepId) + 1);
      });
      const entrySteps = steps.filter((st) => inDegree.get(st.id) === 0);
      const exitSteps = steps.filter((st) => outDegree.get(st.id) === 0);
      const entryStepId = entrySteps[0]?.id || steps[0]?.id || null;
      const exitStepId = exitSteps[exitSteps.length - 1]?.id || steps[steps.length - 1]?.id || null;
      scenarioMap.set(sc.id, {
        entry: entryAnchorId,
        exit: exitAnchorId
      });
      lines.push(`  subgraph ${scId}[\"${(scenarioRef.title || sc.id).replace(/\"/g, '\\"')}\"]`);
      lines.push("    direction TB");
      lines.push(`    ${entryAnchorId}(( ))`);
      lines.push(`    ${exitAnchorId}(( ))`);
      steps.forEach((st) => {
        const actorLabel = st.primaryActorId ? getActorLabel(st.primaryActorId) : "";
        const label = `${st.title || st.id}${actorLabel ? ` (${actorLabel})` : ""}`.replace(/\"/g, '\\"');
        lines.push(`    ${stepIdMap.get(st.id)}[\"${label}\"]`);
      });
      if (entryStepId && stepIdMap.get(entryStepId)) {
        lines.push(`    ${entryAnchorId} --> ${stepIdMap.get(entryStepId)}`);
      }
      if (exitStepId && stepIdMap.get(exitStepId)) {
        lines.push(`    ${stepIdMap.get(exitStepId)} --> ${exitAnchorId}`);
      }
      effectiveEdges.forEach((edge) => {
        const from = stepIdMap.get(edge.fromStepId);
        const to = stepIdMap.get(edge.toStepId);
        if (from && to) lines.push(`    ${from} --> ${to}`);
      });
      lines.push("  end");
      lines.push(`  class ${entryAnchorId},${exitAnchorId} mermaid_anchor`);
    });
    edges.forEach((edge) => {
      const from = scenarioMap.get(edge.source)?.exit;
      const to = scenarioMap.get(edge.target)?.entry;
      if (from && to) lines.push(`  ${from} --> ${to}`);
    });
    lines.push("  classDef mermaid_anchor fill:transparent,stroke:transparent,color:transparent;");
    return lines.join("\n");
  }, [sanitizeMermaidId, getActorLabel, model]);

  const buildMermaidForScenario = useCallback((scenario) => {
    if (!scenario) return "";
    const steps = Object.values(scenario.steps || {}).sort((a, b) => (a.id || "").localeCompare(b.id || ""));
    const idMap = new Map();
    steps.forEach((st, index) => idMap.set(st.id, sanitizeMermaidId(`s_${index + 1}`)));
    const lines = ["flowchart TD"];
    const surfaceOrder = [];
    const stepsBySurface = new Map();
    steps.forEach((st) => {
      const surfaceId = st.surfaceId || "unknown";
      if (!stepsBySurface.has(surfaceId)) {
        stepsBySurface.set(surfaceId, []);
        surfaceOrder.push(surfaceId);
      }
      stepsBySurface.get(surfaceId).push(st);
    });
    surfaceOrder.forEach((surfaceId) => {
      const surfaceLabel = getSurfaceLabel(surfaceId).replace(/\"/g, '\\"');
      const surfaceNodeId = sanitizeMermaidId(`surface_${surfaceId}`);
      lines.push(`  subgraph ${surfaceNodeId}[\"${surfaceLabel}\"]`);
      lines.push("    direction TB");
      stepsBySurface.get(surfaceId).forEach((st) => {
        const actorLabel = st.primaryActorId ? getActorLabel(st.primaryActorId) : "";
        const label = `${st.title || st.id}${actorLabel ? ` (${actorLabel})` : ""}`.replace(/\"/g, '\\"');
        lines.push(`    ${idMap.get(st.id)}[\"${label}\"]`);
      });
      lines.push("  end");
    });
    const depEdges = scenario.dependencies || [];
    const orderedFallbackEdges = steps.length > 1 ? steps.slice(0, -1).map((step, index) => ({
      fromStepId: step.id,
      toStepId: steps[index + 1].id
    })) : [];
    const effectiveEdges = depEdges.length ? depEdges : orderedFallbackEdges;
    effectiveEdges.forEach((edge) => {
      const from = idMap.get(edge.fromStepId);
      const to = idMap.get(edge.toStepId);
      if (from && to) lines.push(`  ${from} --> ${to}`);
    });
    return lines.join("\n");
  }, [sanitizeMermaidId, getActorLabel]);

  const googleApiKey = process.env.NEXT_PUBLIC_GOOGLE_API_KEY;

  useEffect(() => {
    if (!isStepDetails) return;
    if (!stepActorOptions.length) return;
    const exists = stepActorOptions.some((actor) => actor.id === dActor);
    if (!exists) setDActor(stepActorOptions[0].id);
  }, [isStepDetails, stepActorOptions, dActor]);

  useEffect(() => {
    if (addStepMode !== "catalog") return;
    if (!catalogActorOptions.length) return;
    const exists = catalogActorOptions.some((actor) => actor.id === newStepActor);
    if (!exists) setNewStepActor(catalogActorOptions[0].id);
  }, [addStepMode, catalogActorOptions, newStepActor]);


  useEffect(() => {
      if (currentDetailsObject) {
          setDTitle(currentDetailsObject.title || "");
          setDDescription(currentDetailsObject.description || "");
          
          if (isStepDetails) {
            setDSurface(currentDetailsObject.surfaceId || "offchain");
            setDActor(currentDetailsObject.primaryActorId || "engineering");
            setDNotes(currentDetailsObject.notes || "");
            setDInputs(listToText(currentDetailsObject.inputs || []));
            setDOutputs(listToText(currentDetailsObject.outputs || []));
          }
      } else {
          // Clear if nothing selected
          setDTitle("");
          setDDescription("");
      }
      setEditMode(false);
  }, [selectedItemId, currentDetailsObject, isStepDetails, drillDownScenarioId]);

  const saveEdits = async () => {
    if (!model) return;
    const next = structuredClone(model);
    let target = null;

    if (selectedItemId) {
        // Saving Node (Step or Scenario Instance)
        if (activeView.type === 'gp') {
             target = next.goldenPaths[activeView.id].changes[selectedItemId];
        } else {
             const sc = next.scenarios?.[activeView.id] || Object.values(next.goldenPaths).flatMap(gp => Object.values(gp.changes||{})).find(c => c.id === activeView.id);
             target = sc.steps[selectedItemId];
        }
    } else if (subSelectedItemId && activeView.type === 'gp' && drillDownScenarioId) {
        const libId = resolveScenarioLibraryId(next, drillDownScenarioId);
        const scenarioInstance = next.scenarios?.[libId] || next.goldenPaths[activeView.id]?.changes?.[drillDownScenarioId];
        target = scenarioInstance?.steps?.[subSelectedItemId] || null;
    } else {
        // Saving Top Level (GP or Scenario) OR Drill Down Scenario
        if (activeView.type === 'gp') {
             if (drillDownScenarioId) {
                 const libId = resolveScenarioLibraryId(next, drillDownScenarioId);
                 target = next.scenarios?.[libId] || next.goldenPaths[activeView.id].changes[drillDownScenarioId];
             } else {
                 target = next.goldenPaths[activeView.id];
             }
        } else {
             const sc = next.scenarios?.[activeView.id] || Object.values(next.goldenPaths).flatMap(gp => Object.values(gp.changes||{})).find(c => c.id === activeView.id);
             target = sc;
        }
    }

    if (target) {
        target.title = dTitle;
        target.description = dDescription;
        
        // Only steps have these extra fields
        if (isStepDetails) {
            target.surfaceId = dSurface;
            target.primaryActorId = dActor;
            target.notes = dNotes;
            target.inputs = textToList(dInputs);
            target.outputs = textToList(dOutputs);
        }
    }
    await persist(next);
    setEditMode(false);
  };

  const getDetailsTitle = () => {
      if (!currentDetailsObject) return "Details";
      if (activeView.type === 'gp' && drillDownScenarioId && subSelectedItemId) return "Step Details (Scenario)";
      if (activeView.type === 'gp' && drillDownScenarioId) return "Scenario Instance (Drill Down)";
      if (!selectedItemId) return activeView.type === 'gp' ? "Golden Path Details" : "Scenario Details";
      if (activeView.type === 'gp') return "Scenario Instance";
      return "Step Details";
  };

  // --- Node Click Handler Wrapper ---
  const handleNodeClick = (node, event) => {
      const isMulti = event?.shiftKey || event?.metaKey || event?.ctrlKey;
      setNodes((prev) =>
          prev.map((n) => {
              if (n.type !== "stepNode") return n;
              if (!isMulti) return { ...n, selected: n.id === node.id };
              if (n.id !== node.id) return n;
              return { ...n, selected: !n.selected };
          })
      );
      if (activeView.type === 'scenario') {
          setSelectedNodeIds((prev) => {
              if (isMulti) {
                  const next = new Set(prev);
                  if (next.has(node.id)) next.delete(node.id);
                  else next.add(node.id);
                  return Array.from(next);
              }
              return [node.id];
          });
      } else {
          setSelectedNodeIds([node.id]);
      }
      setSelectedItemId(node.id);
      setSubSelectedItemId(null);
      
      // If we are in GP view, clicking a scenario node should trigger Split View
      if (activeView.type === 'gp') {
          setDrillDownScenarioId(node.id);
      }
  };

  const handleSubNodeClick = (node) => {
      setSubSelectedItemId(node.id);
      setSelectedItemId(null);
  };

  useEffect(() => {
      if (activeView.type !== 'scenario') return;
      const ids = nodes
          .filter((n) => n.type === "stepNode" && n.selected)
          .map((n) => n.id)
          .sort();
      const prev = lastSelectionRef.current.main;
      if (ids.length === prev.length && ids.every((id, i) => id === prev[i])) return;
      lastSelectionRef.current.main = ids;
      setSelectedNodeIds(ids);
      if (ids.length === 1) {
          setSelectedItemId(ids[0]);
          setSubSelectedItemId(null);
      } else if (ids.length > 1) {
          setSelectedItemId(null);
      }
  }, [nodes, activeView.type]);

  const handleCreateGroup = async () => {
      if (activeView.type !== 'scenario' || selectedNodeIds.length < 2 || !flowGraph) return;
      const selectedSet = new Set(selectedNodeIds);
      const ranks = selectedNodeIds.map((id) => flowGraph.rank.get(id)).filter((r) => r !== undefined);
      if (ranks.length !== selectedNodeIds.length) return;
      const minRank = Math.min(...ranks);
      const maxRank = Math.max(...ranks);
      const rankSet = new Set(ranks);
      for (let r = minRank; r <= maxRank; r += 1) {
          if (!rankSet.has(r)) {
              alert("Group must be made of successive steps.");
              return;
          }
      }

      const deps = activeObject?.dependencies || [];
      const adjacency = new Map();
      selectedNodeIds.forEach((id) => adjacency.set(id, new Set()));
      deps.forEach((d) => {
          if (selectedSet.has(d.fromStepId) && selectedSet.has(d.toStepId)) {
              adjacency.get(d.fromStepId)?.add(d.toStepId);
              adjacency.get(d.toStepId)?.add(d.fromStepId);
          }
      });
      const stack = [selectedNodeIds[0]];
      const visited = new Set();
      while (stack.length) {
          const cur = stack.pop();
          if (!cur || visited.has(cur)) continue;
          visited.add(cur);
          const neighbors = adjacency.get(cur) || new Set();
          for (const n of neighbors) {
              if (!visited.has(n)) stack.push(n);
          }
      }
      if (visited.size !== selectedNodeIds.length) {
          alert("Group must be made of successive steps.");
          return;
      }
      const title = window.prompt("Group name?");
      if (!title) return;
      const next = structuredClone(model);
      const sc = next.scenarios?.[activeView.id] || Object.values(next.goldenPaths).flatMap(gp => Object.values(gp.changes||{})).find(c => c.id === activeView.id);
      if (!sc) return;
      sc.groups = sc.groups || [];
      sc.groups.push({ id: `grp_${Date.now()}`, title, stepIds: selectedNodeIds.slice(), collapsed: false });
      await persist(next);
      setSelectedNodeIds([]);
      setSelectedItemId(null);
  };


  const handleGoToScenario = () => {
      if (!drillDownScenarioId || !model) return;
      const targetId = resolveScenarioLibraryId(model, drillDownScenarioId);
      setActiveView({ type: 'scenario', id: targetId });
      setLeftTab('scenarios');
      setCenterTab('canvas');
      setSelectedItemId(null);
      setSubSelectedItemId(null);
      setDrillDownScenarioId(null);
  };

  const isSplitView = activeView.type === "gp" && drillDownScenarioId;
  const filteredGoldenPaths = useMemo(() => {
      const list = Object.values(model?.goldenPaths || {}).filter((gp) => matchesQuery(gp, gpSearch));
      const dir = gpSort === "name-desc" ? "desc" : "asc";
      return list.sort(sortByName(dir));
  }, [model, gpSearch, gpSort]);

  const filteredScenarios = useMemo(() => {
      const list = Object.values(model?.scenarios || {}).filter((sc) => matchesQuery(sc, scenarioSearch));
      const dir = scenarioSort === "name-desc" ? "desc" : "asc";
      return list.sort(sortByName(dir));
  }, [model, scenarioSearch, scenarioSort]);

  if (loading || !model) return <div className="p-10">Loading...</div>;

  return (
    <div className="flex h-screen flex-col">
       {/* Topbar */}
       <div className="sticky top-0 z-20 border-b border-slate-200/60 bg-white/75 backdrop-blur px-6 py-4 shadow-[0_12px_30px_rgba(15,23,42,0.08)]">
         <div className="flex items-center justify-between">
           <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-2xl border border-slate-200/70 bg-white/80 shadow-[0_10px_20px_rgba(15,23,42,0.08)] text-slate-800">
                <Icon name="graph" className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[13.5px] font-extrabold tracking-tight">Golden Path Builder</div>
                <div className="text-xs text-slate-500">Active View: {activeView.type === 'gp' ? 'Golden Path (Macro)' : activeView.type === 'scenario' ? 'Scenario (Micro)' : 'None'}</div>
              </div>
           </div>
           <div className="hidden items-center gap-2 md:flex" />
         </div>
       </div>

       <div className="flex-1 overflow-hidden px-5 py-4">
        <div className="grid h-full grid-cols-[300px_1fr_380px] gap-4">
            
            {/* LEFT PANE */}
            <div className="flex flex-col h-full gap-4">
                <div className="flex rounded-lg bg-slate-100 p-1">
                    <button 
                        className={`flex-1 py-1.5 text-xs font-bold rounded-md ${leftTab==='gps'?'bg-white shadow-sm':'text-slate-500 hover:text-slate-700'}`}
                        onClick={()=>setLeftTab('gps')}
                    >
                        Golden Paths
                    </button>
                    <button 
                        className={`flex-1 py-1.5 text-xs font-bold rounded-md ${leftTab==='scenarios'?'bg-white shadow-sm':'text-slate-500 hover:text-slate-700'}`}
                        onClick={()=>setLeftTab('scenarios')}
                    >
                        Scenarios
                    </button>
                </div>

                <Card title={leftTab === 'gps' ? "Golden Paths" : "Scenario Library"} subtitle={leftTab==='scenarios'?"Drag to Graph to add":"Select to view"}>
                    <div className="h-full overflow-y-auto p-2 space-y-2">
                        <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
                            <div className="flex items-center gap-2">
                                <input
                                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-300"
                                    placeholder={leftTab === 'gps' ? "Search by name or description" : "Search by name or description"}
                                    value={leftTab === 'gps' ? gpSearch : scenarioSearch}
                                    onChange={(e) => leftTab === 'gps' ? setGpSearch(e.target.value) : setScenarioSearch(e.target.value)}
                                />
                                <button
                                    type="button"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                    title={leftTab === 'gps' ? (gpSort === "name-asc" ? "Sort A–Z" : "Sort Z–A") : (scenarioSort === "name-asc" ? "Sort A–Z" : "Sort Z–A")}
                                    onClick={() => {
                                        if (leftTab === "gps") {
                                            setGpSort(gpSort === "name-asc" ? "name-desc" : "name-asc");
                                        } else {
                                            setScenarioSort(scenarioSort === "name-asc" ? "name-desc" : "name-asc");
                                        }
                                    }}
                                    aria-label="Toggle sort order"
                                >
                                    <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M8 6h8" />
                                        <path d="M8 10h6" />
                                        <path d="M8 14h4" />
                                        <path d="M15 18l3-3 3 3" />
                                        <path d="M18 15v6" />
                                    </svg>
                                </button>
                                <span className="text-[11px] font-semibold text-slate-500">
                                    {leftTab === 'gps' ? filteredGoldenPaths.length : filteredScenarios.length}
                                </span>
                            </div>
                        </div>
                        {leftTab === 'gps' ? (
                            <>
                                {filteredGoldenPaths.map(gp => (
                                    <div 
                                        key={gp.id}
                                        className={`w-full group relative rounded-xl border transition ${activeView.id === gp.id ? 'border-blue-500 bg-blue-50' : 'border-slate-200 hover:border-blue-300 bg-white'}`}
                                    >
                                        <button 
                                            onClick={() => { setActiveView({ type: 'gp', id: gp.id }); setSelectedItemId(null); setDrillDownScenarioId(null); }}
                                            className="w-full text-left p-3"
                                        >
                                            <div className="font-bold text-sm pr-6">{gp.title}</div>
                                            <div className="text-xs text-slate-500 mt-1">{Object.keys(gp.changes||{}).length} scenarios</div>
                                        </button>
                                        <button 
                                            className="absolute top-2 right-2 text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity p-1"
                                            onClick={(e) => { e.stopPropagation(); handleDeleteItem('gp', gp.id); }}
                                            title="Delete Golden Path"
                                        >
                                            ✕
                                        </button>
                                    </div>
                                ))}
                                <button 
                                    onClick={() => setCreateGpOpen(true)}
                                    className="w-full py-2 text-xs font-bold text-blue-600 border border-dashed border-blue-200 rounded-xl hover:bg-blue-50"
                                >
                                    + Create Golden Path
                                </button>
                            </>
                        ) : (
                            <>
                                {filteredScenarios.map(sc => (
                                    <div 
                                        key={sc.id}
                                        draggable
                                        onDragStart={(e) => e.dataTransfer.setData("scenarioId", sc.id)}
                                        className={`group relative w-full rounded-xl border transition cursor-grab active:cursor-grabbing ${activeView.id === sc.id ? 'border-blue-500 bg-blue-50' : 'border-slate-200 hover:border-blue-300 bg-white'}`}
                                    >
                                        <div
                                            onClick={() => { setActiveView({ type: 'scenario', id: sc.id }); setSelectedItemId(null); }}
                                            className="w-full text-left p-3"
                                        >
                                            <div className="font-bold text-sm pr-6">{sc.title}</div>
                                            <div className="text-xs text-slate-500 mt-1">{Object.keys(sc.steps||{}).length} steps</div>
                                        </div>
                                        <button 
                                            className={`absolute top-2 right-2 text-slate-400 hover:text-red-500 transition-opacity p-1 ${activeView.id === sc.id ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"}`}
                                            onClick={(e) => { e.stopPropagation(); handleDeleteItem('scenario', sc.id); }}
                                            title="Delete Scenario"
                                        >
                                            ✕
                                        </button>
                                    </div>
                                ))}
                                <button 
                                    onClick={() => setCreateScenarioOpen(true)}
                                    className="w-full py-2 text-xs font-bold text-blue-600 border border-dashed border-blue-200 rounded-xl hover:bg-blue-50"
                                >
                                    + Create Scenario
                                </button>
                            </>
                        )}
                    </div>
                </Card>
            </div>

            {/* MID PANE (GRAPH/FLOW) */}
            <div className="flex flex-col h-full gap-4">
                {isSplitView ? (
                    <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
                        {/* Main Canvas Card */}
                        <div className="flex flex-col overflow-hidden rounded-[18px] border border-slate-200 bg-white shadow-sm">
                            <div className="border-b border-slate-200 px-4 py-3">
                                <div className="text-sm font-extrabold">{activeObject?.title || "Canvas"}</div>
                                <div className="mt-1.5 text-xs text-slate-500">{activeView.type === 'gp' ? "Connecting Scenarios" : "Connecting Steps"}</div>
                            </div>
                            <div className="relative flex-1 overflow-hidden">
                                <div 
                                    className="absolute inset-0 bg-slate-50"
                                    onDrop={handleDropScenario}
                                    onDragOver={(e) => e.preventDefault()}
                                >
                                    {activeView.type !== 'none' && (
                                        <>
                                            {/* Tabs / Filters Overlay */}
                                            <div className="absolute left-0 top-0 z-30 w-full pointer-events-none">
                                                <div className="pointer-events-auto sticky top-0 bg-white/85 backdrop-blur border-b border-slate-200 px-4 py-3 flex items-center justify-between">
                                                    <div className="inline-flex overflow-hidden rounded-full border border-slate-200 bg-white shadow-sm">
                                                        <button
                                                            className={`px-3 py-1.5 text-xs font-semibold ${centerTab === "canvas" ? "bg-slate-950 text-white" : "text-slate-700 hover:bg-slate-50"}`}
                                                            onClick={() => setCenterTab("canvas")}
                                                        >
                                                            Canvas
                                                        </button>
                                                        <button
                                                            className={`px-3 py-1.5 text-xs font-semibold ${centerTab === "flow" ? "bg-slate-950 text-white" : "text-slate-700 hover:bg-slate-50"}`}
                                                            onClick={() => setCenterTab("flow")}
                                                            disabled={activeView.type === 'gp'}
                                                            title={activeView.type === 'gp' ? "Flow view available for Scenarios only" : ""}
                                                        >
                                                            Flow
                                                        </button>
                                                    </div>

                                                    {/* Flow Filters */}
                                                    {centerTab === 'flow' && activeView.type === 'scenario' && (
                                                        <div className="flex items-center gap-3 ml-4">
                                                            <select className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs outline-none" value={flowSurface} onChange={(e) => { setFlowSurface(e.target.value); setFlowActor("all"); }}>
                                                                <option value="all">All Surfaces</option>
                                                                {surfaces.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                                                            </select>
                                                            <select className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs outline-none" value={flowActor} onChange={(e) => setFlowActor(e.target.value)}>
                                                                <option value="all">All Actors</option>
                                                                {(flowSurface === "all" ? actors : actorOptionsForSurface(flowSurface)).map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                                                            </select>
                                                        </div>
                                                    )}

                                                    {activeView.type === 'gp' && (
                            <button 
                                onClick={() => setLeftTab('scenarios')}
                                className="ml-auto pointer-events-auto rounded-full bg-white border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50"
                            >
                                                        <span className="inline-flex items-center gap-1">
                                                            <Icon name="plus" className="h-3.5 w-3.5" />
                                                            Add Scenario
                                                        </span>
                            </button>
                        )}
                                                </div>
                                            </div>

                                            {centerTab === 'canvas' ? (
                                                <>
                                                <Graph 
                                                    nodes={nodes}
                                                    edges={edges}
                                                    onNodesChange={onNodesChange}
                                                    onEdgesChange={onEdgesChange}
                                                    onConnect={handleConnect}
                                                    onDeleteNode={handleDeleteNode}
                                                    onDeleteEdge={handleDeleteEdge}
                                                    onNodeClick={handleNodeClick}
                                                    selectedNodeIds={selectedNodeIds}
                                                    onPaneClick={() => { setSelectedItemId(null); setSubSelectedItemId(null); setSelectedNodeIds([]); }}
                                                    onUngroupGroup={handleUngroup}
                                                />
                                            {activeView.type === 'scenario' && (
                                                <div className="absolute bottom-4 right-4 flex gap-2 pointer-events-auto">
                                                    <button
                                                        onClick={handleCreateGroup}
                                                        className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-md hover:bg-slate-50 disabled:opacity-50"
                                                        disabled={selectedNodeIds.length < 2}
                                                    >
                                                        Group selected
                                                    </button>
                                                    <button
                                                        onClick={() => setAddOpen(true)}
                                                        className="rounded-full bg-slate-950 px-4 py-2 text-sm font-semibold text-white shadow-md hover:bg-slate-900"
                                                        >
                                                        + Add step
                                                    </button>
                                                </div>
                                            )}
                                                </>
                                            ) : (
                                                <div className="p-4 pt-16 overflow-y-auto h-full">
                                                    <div className="grid gap-2">
                                                        {flowFilteredIds.map(id => {
                                                            const s = activeObject.steps[id];
                                                            const level = flowGraph.rank.get(id) || 0;
                                                            return (
                                                                <div 
                                                                    key={id} 
                                                                    role="button"
                                                                    tabIndex={0}
                                                                    onClick={() => setSelectedItemId(id)}
                                                                    onKeyDown={(e) => (e.key==='Enter'||e.key===' ') && setSelectedItemId(id)}
                                                                    className={`w-full rounded-2xl border px-3 py-2 text-left shadow-sm transition ${selectedItemId === id ? "border-blue-300 bg-blue-50/50" : "border-slate-200 bg-white hover:bg-slate-50"}`}
                                                                >
                                                                    <div className="flex items-center gap-3">
                                                                        <span className="inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-extrabold text-slate-700">L{level}</span>
                                                                        <div className="flex-1 min-w-0">
                                                                            <div className="font-extrabold text-[13.5px] text-slate-900 truncate">{s.title}</div>
                                                                            <div className="flex gap-2 text-xs text-slate-500 mt-0.5">
                                                                                <span>{getSurfaceLabel(s.surfaceId)}</span>
                                                                                <span>•</span>
                                                                                <span className="text-blue-600">{getActorLabel(s.primaryActorId)}</span>
                                                                            </div>
                                                                        </div>
                                                                        <button 
                                                                            className="shrink-0 text-xs font-semibold text-slate-500 hover:text-blue-600 hover:underline"
                                                                            onClick={(e) => { e.stopPropagation(); setSelectedItemId(id); setCenterTab("canvas"); }}
                                                                        >
                                                                            View →
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                        {flowFilteredIds.length === 0 && <div className="text-center text-slate-500 mt-10">No steps match the filter.</div>}
                                                    </div>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Drill Down Card (Split View) */}
                        <Card 
                            title={`Scenario Explorer: ${drillScenario?.title || ''}`} 
                            subtitle="Scenario steps (editable)"
                            actions={
                                <div className="flex items-center gap-2">
                                    <button 
                                        onClick={handleGoToScenario}
                                        className="text-xs font-bold text-blue-600 hover:text-blue-700"
                                    >
                                        Go to scenario
                                    </button>
                                    <button 
                                        onClick={() => { setDrillDownScenarioId(null); setSubSelectedItemId(null); }}
                                        className="text-xs font-bold text-slate-500 hover:text-slate-800"
                                    >
                                        Close
                                    </button>
                                </div>
                            }
                        >
                            <div className="absolute inset-0 bg-slate-50 border-t border-slate-200">
                             <Graph 
                                nodes={subNodes}
                                edges={subEdges}
                                onNodesChange={onSubNodesChange}
                                onEdgesChange={onSubEdgesChange}
                                onConnect={handleSubConnect}
                                onDeleteNode={handleSubDeleteNode} 
                                onDeleteEdge={handleSubDeleteEdge}
                                onNodeClick={handleSubNodeClick}
                                selectedNodeIds={subSelectedItemId ? [subSelectedItemId] : []}
                                onPaneClick={() => { setSubSelectedItemId(null); }}
                            />
                            </div>
                        </Card>
                    </div>
                ) : (
                    <div className="flex-1 flex flex-col overflow-hidden rounded-[18px] border border-slate-200 bg-white shadow-sm">
                        <div className="border-b border-slate-200 px-4 py-3">
                            <div className="text-sm font-extrabold">{activeObject?.title || "Canvas"}</div>
                            <div className="mt-1.5 text-xs text-slate-500">{activeView.type === 'gp' ? "Connecting Scenarios" : "Connecting Steps"}</div>
                        </div>
                        <div className="relative flex-1 overflow-hidden">
                            <div 
                                className="absolute inset-0 bg-slate-50"
                                onDrop={handleDropScenario}
                                onDragOver={(e) => e.preventDefault()}
                            >
                                {activeView.type !== 'none' && (
                                    <>
                                        {/* Tabs / Filters Overlay */}
                                        <div className="absolute left-0 top-0 z-30 w-full pointer-events-none">
                                            <div className="pointer-events-auto sticky top-0 bg-white/85 backdrop-blur border-b border-slate-200 px-4 py-3 flex items-center justify-between">
                                                <div className="inline-flex overflow-hidden rounded-full border border-slate-200 bg-white shadow-sm">
                                                    <button
                                                        className={`px-3 py-1.5 text-xs font-semibold ${centerTab === "canvas" ? "bg-slate-950 text-white" : "text-slate-700 hover:bg-slate-50"}`}
                                                        onClick={() => setCenterTab("canvas")}
                                                    >
                                                        Canvas
                                                    </button>
                                                    <button
                                                        className={`px-3 py-1.5 text-xs font-semibold ${centerTab === "flow" ? "bg-slate-950 text-white" : "text-slate-700 hover:bg-slate-50"}`}
                                                        onClick={() => setCenterTab("flow")}
                                                        disabled={activeView.type === 'gp'}
                                                        title={activeView.type === 'gp' ? "Flow view available for Scenarios only" : ""}
                                                    >
                                                        Flow
                                                    </button>
                                                </div>

                                                {/* Flow Filters */}
                                                {centerTab === 'flow' && activeView.type === 'scenario' && (
                                                    <div className="flex items-center gap-3 ml-4">
                                                        <select className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs outline-none" value={flowSurface} onChange={(e) => { setFlowSurface(e.target.value); setFlowActor("all"); }}>
                                                            <option value="all">All Surfaces</option>
                                                            {surfaces.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                                                        </select>
                                                        <select className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs outline-none" value={flowActor} onChange={(e) => setFlowActor(e.target.value)}>
                                                            <option value="all">All Actors</option>
                                                            {(flowSurface === "all" ? actors : actorOptionsForSurface(flowSurface)).map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                                                        </select>
                                                    </div>
                                                )}

                                                {activeView.type === 'gp' && (
                                                    <button 
                                                        onClick={() => setLeftTab('scenarios')}
                                                        className="ml-auto pointer-events-auto rounded-full bg-white border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50"
                                                    >
                                                        + Add Scenario
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        {centerTab === 'canvas' ? (
                                            <>
                                                <Graph 
                                                    nodes={nodes}
                                                    edges={edges}
                                                    onNodesChange={onNodesChange}
                                                    onEdgesChange={onEdgesChange}
                                                    onConnect={handleConnect}
                                                    onDeleteNode={handleDeleteNode}
                                                    onDeleteEdge={handleDeleteEdge}
                                                    onNodeClick={handleNodeClick}
                                                    selectedNodeIds={selectedNodeIds}
                                                    onPaneClick={() => { setSelectedItemId(null); setSubSelectedItemId(null); setSelectedNodeIds([]); setDrillDownScenarioId(null); }}
                                                    onUngroupGroup={handleUngroup}
                                                />
                                                {activeView.type === 'scenario' && (
                                                    <div className="absolute bottom-4 right-4 flex gap-2 pointer-events-auto">
                                                        <button
                                                            onClick={handleCreateGroup}
                                                            className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-md hover:bg-slate-50 disabled:opacity-50"
                                                            disabled={selectedNodeIds.length < 2}
                                                        >
                                                            <span className="inline-flex items-center gap-2">
                                                                <Icon name="group" className="h-4 w-4" />
                                                                Create Group
                                                            </span>
                                                        </button>
                                                        <button
                                                            onClick={() => setAddOpen(true)}
                                                            className="rounded-full bg-slate-950 px-4 py-2 text-sm font-semibold text-white shadow-md hover:bg-slate-900"
                                                            >
                                                            <span className="inline-flex items-center gap-2">
                                                                <Icon name="plus" className="h-4 w-4" />
                                                                Add step
                                                            </span>
                                                        </button>
                                                    </div>
                                                )}
                                            </>
                                        ) : (
                                            <div className="p-4 pt-16 overflow-y-auto h-full">
                                                <div className="grid gap-2">
                                                    {flowFilteredIds.map(id => {
                                                        const s = activeObject.steps[id];
                                                        const level = flowGraph.rank.get(id) || 0;
                                                        return (
                                                            <div 
                                                                key={id} 
                                                                role="button"
                                                                tabIndex={0}
                                                                onClick={() => setSelectedItemId(id)}
                                                                onKeyDown={(e) => (e.key==='Enter'||e.key===' ') && setSelectedItemId(id)}
                                                                className={`w-full rounded-2xl border px-3 py-2 text-left shadow-sm transition ${selectedItemId === id ? "border-blue-300 bg-blue-50/50" : "border-slate-200 bg-white hover:bg-slate-50"}`}
                                                            >
                                                                <div className="flex items-center gap-3">
                                                                    <span className="inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-extrabold text-slate-700">L{level}</span>
                                                                    <div className="flex-1 min-w-0">
                                                                        <div className="font-extrabold text-[13.5px] text-slate-900 truncate">{s.title}</div>
                                                                        <div className="flex gap-2 text-xs text-slate-500 mt-0.5">
                                                                            <span>{getSurfaceLabel(s.surfaceId)}</span>
                                                                            <span>•</span>
                                                                            <span className={getActorTextClass(s.primaryActorId)}>{getActorLabel(s.primaryActorId)}</span>
                                                                        </div>
                                                                    </div>
                                                                    <button 
                                                                        className="shrink-0 text-xs font-semibold text-slate-500 hover:text-blue-600 hover:underline"
                                                                        onClick={(e) => { e.stopPropagation(); setSelectedItemId(id); setCenterTab("canvas"); }}
                                                                    >
                                                                        View →
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                    {flowFilteredIds.length === 0 && <div className="text-center text-slate-500 mt-10">No steps match the filter.</div>}
                                                </div>
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* RIGHT PANE (DETAILS) */}
            <Card
              title={getDetailsTitle()}
              subtitle={currentDetailsObject?.title || "None selected"}
              actions={(
                <div className="flex gap-2">
                  {activeView.type === "gp" && !selectedItemId && !subSelectedItemId && (
                    <>
                      <button
                        onClick={openExportModal}
                        className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Icon name="upload" className="h-3.5 w-3.5" />
                          Export to Sheets
                        </span>
                      </button>
                    </>
                  )}
                  {activeView.type === "scenario" && (
                    <button
                      onClick={openMermaidModal}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Icon name="mermaid" className="h-3.5 w-3.5" />
                        Mermaid
                      </span>
                    </button>
                  )}
                </div>
              )}
            >
                <div className="p-4 h-full overflow-y-auto">
                    {addOpen && activeView.type === "scenario" ? (
                        <div className="flex h-full flex-col gap-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="text-sm font-extrabold text-slate-900">Add step</div>
                                <div className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 p-1">
                                    <button
                                        className={`rounded-full px-3 py-1.5 text-xs font-semibold ${addStepMode === "scratch" ? "bg-slate-950 text-white" : "text-slate-600 hover:text-slate-900"}`}
                                        onClick={() => setAddStepMode("scratch")}
                                    >
                                        From scratch
                                    </button>
                                    <button
                                        className={`rounded-full px-3 py-1.5 text-xs font-semibold ${addStepMode === "catalog" ? "bg-slate-950 text-white" : "text-slate-600 hover:text-slate-900"}`}
                                        onClick={() => setAddStepMode("catalog")}
                                        disabled={catalogSteps.length === 0}
                                        title={catalogSteps.length === 0 ? "No catalog steps available" : ""}
                                    >
                                        From catalog
                                    </button>
                                </div>
                            </div>

                            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                                {addStepMode === "catalog" && (
                                    <>
                                        <div className="sticky top-0 z-10 bg-white p-3 shadow-sm">
                                            <div className="grid gap-1.5">
                                                <label className="text-xs font-bold text-slate-600">Filters</label>
                                                <div className="grid grid-cols-[1.5fr_auto_auto] items-center gap-2">
                                                    <input
                                                        className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300"
                                                        placeholder="Search title, actor, surface"
                                                        value={catalogSearch}
                                                        onChange={(e) => setCatalogSearch(e.target.value)}
                                                    />
                                                    <div className="relative">
                                                        <select
                                                            className="h-9 w-9 appearance-none rounded-full border-0 bg-slate-100 text-transparent outline-none focus:ring-2 focus:ring-blue-200"
                                                            value={catalogSurfaceFilter}
                                                            onChange={(e) => setCatalogSurfaceFilter(e.target.value)}
                                                            title="Filter by surface"
                                                        >
                                                            <option value="all">All surfaces</option>
                                                            {surfaces.map((s) => (
                                                                <option key={s.id} value={s.id}>{s.label}</option>
                                                            ))}
                                                        </select>
                                                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-slate-600">
                                                            <Icon name="surface" className="h-4 w-4" />
                                                        </span>
                                                    </div>
                                                    <div className="relative">
                                                        <select
                                                            className="h-9 w-9 appearance-none rounded-full border-0 bg-slate-100 text-transparent outline-none focus:ring-2 focus:ring-blue-200"
                                                            value={catalogActorFilter}
                                                            onChange={(e) => setCatalogActorFilter(e.target.value)}
                                                            title="Filter by actor"
                                                        >
                                                            <option value="all">All actors</option>
                                                            {actors.map((a) => (
                                                                <option key={a.id} value={a.id}>{a.label}</option>
                                                            ))}
                                                        </select>
                                                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-slate-600">
                                                            <Icon name="actor" className="h-4 w-4" />
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="mt-4 flex min-h-0 flex-1 flex-col gap-1.5">
                                            <label className="text-xs font-bold text-slate-600">Catalog steps</label>
                                            <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white p-2">
                                                <div className="grid h-full gap-2 overflow-y-auto pr-1">
                                                    {filteredCatalogSteps.map((step) => {
                                                        const isSelected = catalogStepId === step.id;
                                                        const allowedActorIds = getAllowedActorIds(step);
                                                        const actorLabels = allowedActorIds.length ? allowedActorIds.map((id) => getActorLabel(id)) : ["Any actor"];
                                                        return (
                                                            <button
                                                                key={step.id}
                                                                type="button"
                                                                onClick={() => {
                                                                    const nextSurface = step.surfaceId || newStepSurface;
                                                                    const fallbackActors = actorOptionsForSurface(nextSurface);
                                                                    const nextActor = allowedActorIds.length ? allowedActorIds[0] : (fallbackActors[0]?.id || newStepActor);
                                                                    setCatalogStepId(step.id);
                                                                    setNewStepSurface(nextSurface);
                                                                    if (nextActor) setNewStepActor(nextActor);
                                                                }}
                                                                className={`w-full rounded-xl border px-3 py-2 text-left transition ${isSelected ? "border-slate-900 bg-slate-950 text-white" : "border-slate-200 bg-white hover:bg-slate-50"}`}
                                                            >
                                                                <div className="text-sm font-extrabold">{step.title || "Untitled step"}</div>
                                                                <div className={`mt-1 flex flex-wrap gap-2 text-xs ${isSelected ? "text-slate-200" : "text-slate-500"}`}>
                                                                    {actorLabels.map((label) => (
                                                                        <span key={label} className={`rounded-full border px-2 py-0.5 ${isSelected ? "border-slate-700 bg-slate-900" : "border-slate-200 bg-slate-50"}`}>
                                                                            {label}
                                                                        </span>
                                                                    ))}
                                                                    <span className={`rounded-full border px-2 py-0.5 ${isSelected ? "border-slate-700 bg-slate-900" : "border-slate-200 bg-slate-50"}`}>
                                                                        {getSurfaceLabel(step.surfaceId)}
                                                                    </span>
                                                                </div>
                                                                {isSelected && step.description && (
                                                                    <div className="mt-2 pl-1 text-xs text-slate-300">
                                                                        {step.description}
                                                                    </div>
                                                                )}
                                                            </button>
                                                        );
                                                    })}
                                                    {filteredCatalogSteps.length === 0 && (
                                                        <div className="rounded-xl border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-400">
                                                            No steps match the filters.
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                )}

                                {addStepMode === "scratch" && (
                                    <>
                                        <div className="grid gap-1.5">
                                            <label className="text-xs font-bold text-slate-600">Title</label>
                                            <input className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300" value={newStepTitle} onChange={e=>setNewStepTitle(e.target.value)} placeholder="Title" />
                                        </div>
                                        <div className="mt-4 grid grid-cols-2 gap-3">
                                            <div className="grid gap-1.5">
                                                <label className="text-xs font-bold text-slate-600">Surface</label>
                                                <select className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300" value={newStepSurface} onChange={e=>setNewStepSurface(e.target.value)}>
                                                    {surfaces.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}
                                                </select>
                                            </div>
                                            <div className="grid gap-1.5">
                                                <label className="text-xs font-bold text-slate-600">Actor</label>
                                                <select className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300" value={newStepActor} onChange={e=>setNewStepActor(e.target.value)}>
                                                    {actorOptionsForSurface(newStepSurface).map(a=><option key={a.id} value={a.id}>{a.label}</option>)}
                                                </select>
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>

                            <div className="border-t border-slate-100 pt-3">
                                {addStepMode === "catalog" && (
                                    <>
                                        <div className="grid gap-1.5">
                                            <label className="text-xs font-bold text-slate-600">Actor</label>
                                            <select
                                                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300 disabled:bg-slate-50 disabled:text-slate-400"
                                                value={newStepActor}
                                                onChange={(e) => setNewStepActor(e.target.value)}
                                                disabled={!catalogStepId}
                                            >
                                                {catalogActorOptions.map((a) => (
                                                    <option key={a.id} value={a.id}>{a.label}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </>
                                )}
                                <div className="mt-4 flex justify-end gap-2">
                                    <button onClick={() => setAddOpen(false)} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50">Cancel</button>
                                    <button
                                        onClick={handleAddStep}
                                        className="rounded-full bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                                        disabled={addStepMode === "catalog" && !catalogStepId}
                                    >
                                        Create Step
                                    </button>
                                </div>
                            </div>
                        </div>
                    ) : currentDetailsObject ? (
                        <div className="grid gap-3">
                             <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <div className="text-sm font-extrabold break-words">{currentDetailsObject.title}</div>
                                    <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-500">
                                        {isStepDetails && currentDetailsObject.surfaceId && (
                                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5">
                                            <Icon name="surface" className="h-3.5 w-3.5 text-slate-500" />
                                            {getSurfaceLabel(currentDetailsObject.surfaceId)}
                                          </span>
                                        )}
                                        {isStepDetails && currentDetailsObject.primaryActorId && (
                                          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${getActorBadgeClass(currentDetailsObject.primaryActorId)}`}>
                                            <Icon name="actor" className="h-3.5 w-3.5" />
                                            {getActorLabel(currentDetailsObject.primaryActorId)}
                                          </span>
                                        )}
                                        {activeView.type === 'gp' && !selectedItemId && !subSelectedItemId && (
                                          <span className="inline-flex items-center gap-1 rounded-full border border-yellow-200 bg-yellow-50 px-2 py-0.5 text-yellow-700">
                                            <Icon name="gp" className="h-3.5 w-3.5" />
                                            Golden Path
                                          </span>
                                        )}
                                        {(activeView.type === 'scenario' && !selectedItemId) && (
                                          <span className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-purple-700">
                                            <Icon name="scenario" className="h-3.5 w-3.5" />
                                            Scenario
                                          </span>
                                        )}
                                    </div>
                                </div>
                                <div className="flex flex-col gap-2 shrink-0">
                                     {!editMode ? (
                                        <button
                                            onClick={() => setEditMode(true)}
                                            className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
                                            disabled={isCatalogReference}
                                            title={isCatalogReference ? "Catalog reference steps are read-only" : "Edit"}
                                        >
                                            Edit
                                        </button>
                                     ) : (
                                        <div className="flex gap-2">
                                            <button onClick={() => setEditMode(false)} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50">Cancel</button>
                                            <button onClick={saveEdits} className="rounded-full bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900">Save</button>
                                        </div>
                                     )}
                                     {(selectedItemId || subSelectedItemId) && (
                                         <button onClick={deleteSelectedStep} className="rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100">Delete</button>
                                     )}
                                </div>
                             </div>
                             {isCatalogReference && (
                                <div className="mt-1 flex items-center gap-2 rounded-xl border border-yellow-200 bg-yellow-50 px-3 py-2 text-xs font-semibold text-yellow-900">
                                    <span aria-hidden="true">⚠️</span>
                                    Catalog reference step — edits are disabled.
                                </div>
                             )}
                             
                             {editMode ? (
                                 <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm mt-2">
                                     <div className="grid gap-1.5">
                                         <label className="text-xs font-bold text-slate-600">Title</label>
                                         <input className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300" value={dTitle} onChange={e=>setDTitle(e.target.value)} />
                                     </div>
                                     
                                     {/* Description is available for all types */}
                                     <div className="grid gap-1.5">
                                         <label className="text-xs font-bold text-slate-600">Description</label>
                                         <textarea className="min-h-[84px] w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300" value={dDescription} onChange={e=>setDDescription(e.target.value)} placeholder="Description of this item..." />
                                     </div>

                                     {isStepDetails && (
                                         <>
                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="grid gap-1.5">
                                                    <label className="text-xs font-bold text-slate-600">Surface</label>
                                                    <select className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300" value={dSurface} onChange={e=>setDSurface(e.target.value)}>
                                                        {surfaces.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}
                                                    </select>
                                                </div>
                                                <div className="grid gap-1.5">
                                                    <label className="text-xs font-bold text-slate-600">Actor</label>
                                                    <select className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300" value={dActor} onChange={e=>setDActor(e.target.value)}>
                                                        {stepActorOptions.map(a=><option key={a.id} value={a.id}>{a.label}</option>)}
                                                    </select>
                                                </div>
                                            </div>
                                            <div className="grid gap-1.5">
                                                <label className="text-xs font-bold text-slate-600">Notes</label>
                                                <textarea className="min-h-[60px] w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300" value={dNotes} onChange={e=>setDNotes(e.target.value)} />
                                            </div>
                                            <div className="grid gap-1.5">
                                                <label className="text-xs font-bold text-slate-600">Inputs</label>
                                                <textarea className="min-h-[60px] w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300" value={dInputs} onChange={e=>setDInputs(e.target.value)} placeholder="One per line" />
                                            </div>
                                            <div className="grid gap-1.5">
                                                <label className="text-xs font-bold text-slate-600">Outputs</label>
                                                <textarea className="min-h-[60px] w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300" value={dOutputs} onChange={e=>setDOutputs(e.target.value)} placeholder="One per line" />
                                            </div>
                                         </>
                                     )}
                                 </div>
                             ) : (
                                 <div className="grid gap-4 mt-2">
                                     <div className="border-t border-slate-100 pt-3">
                                         <div className="text-xs font-bold text-slate-700">Description</div>
                                         <div className="mt-2 text-sm text-slate-700">
                                            <Markdown text={currentDetailsObject.description} />
                                            {!currentDetailsObject.description && <span className="text-slate-400">No description.</span>}
                                         </div>
                                     </div>

                                     {isStepDetails ? (
                                         <>
                                             <div className="border-t border-slate-100 pt-3">
                                                 <div className="text-xs font-bold text-slate-700">Inputs</div>
                                                 <div className="mt-2">{listText(currentDetailsObject.inputs, (x) => x)}</div>
                                             </div>
                                             <div className="border-t border-slate-100 pt-3">
                                                 <div className="text-xs font-bold text-slate-700">Outputs</div>
                                                 <div className="mt-2">{listText(currentDetailsObject.outputs, (x) => x)}</div>
                                             </div>
                                             <div className="border-t border-slate-100 pt-3">
                                                 <div className="text-xs font-bold text-slate-700">Notes</div>
                                                 <div className="mt-2 text-sm text-slate-700">
                                                    <Markdown text={currentDetailsObject.notes} />
                                                    {!currentDetailsObject.notes && <span className="text-slate-400">No notes.</span>}
                                                 </div>
                                             </div>
                                         </>
                                     ) : (
                                        <div className="text-sm text-slate-500 italic mt-2">
                                            {selectedItemId ? "This is a scenario instance in the Golden Path. You can edit its title/description here, but its logic is defined in the Scenario Library." : "Top-level details for this view."}
                                        </div>
                                     )}
                                 </div>
                             )}
                        </div>
                    ) : (
                        <div className="text-sm text-slate-400 text-center mt-10">Select an item to view details.</div>
                    )}
                </div>
            </Card>
        </div>
       </div>
       {/* Modals */}
       <Modal open={createGpOpen} title="Create Golden Path" onClose={() => setCreateGpOpen(false)}>
            <div className="space-y-4">
                <div>
                    <label className="block text-xs font-bold text-slate-700">Name</label>
                    <input className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300 mt-1" value={newGpTitle} onChange={(e) => setNewGpTitle(e.target.value)} placeholder="e.g. Disaster Recovery" />
                </div>
                <div className="flex justify-end gap-2">
                    <button onClick={() => setCreateGpOpen(false)} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50">Cancel</button>
                    <button onClick={handleCreateGoldenPath} className="rounded-full bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900">Create</button>
                </div>
            </div>
       </Modal>

        <Modal open={createScenarioOpen} title="Create Scenario" onClose={() => setCreateScenarioOpen(false)}>
            <div className="space-y-4">
                <div>
                    <label className="block text-xs font-bold text-slate-700">Name</label>
                    <input className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300 mt-1" value={newScenarioTitle} onChange={(e) => setNewScenarioTitle(e.target.value)} placeholder="e.g. Governance Vote" />
                </div>
                <div className="flex justify-end gap-2">
                    <button onClick={() => setCreateScenarioOpen(false)} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50">Cancel</button>
                    <button onClick={handleCreateScenario} className="rounded-full bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900">Create</button>
                </div>
            </div>
       </Modal>

        <Modal open={exportOpen} title="Export Golden Path" onClose={() => setExportOpen(false)}>
            <div className="grid gap-4">
                {googleAuth.loading ? (
                    <div className="text-sm text-slate-500">Checking Google authorization...</div>
                ) : googleAuth.authenticated ? (
                    <>
                        <div className="grid gap-2">
                            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                    className={`h-full rounded-full bg-slate-900 transition-all ${exportStep === 1 ? "w-1/2" : "w-full"}`}
                                />
                            </div>
                            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                                <span className={exportStep === 1 ? "text-slate-900" : ""}>Step 1: Choose destination</span>
                                <span className={exportStep === 2 ? "text-slate-900" : ""}>Step 2: Export</span>
                            </div>
                        </div>
                        {exportStep === 1 ? (
                            <>
                                <div className="grid gap-1.5">
                                    <label className="text-xs font-bold text-slate-600">New spreadsheet name</label>
                                    <input
                                        className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300"
                                        value={newSpreadsheetName}
                                        onChange={(e) => setNewSpreadsheetName(e.target.value)}
                                        placeholder="GP - Membership Update - 2024-09-19"
                                    />
                                    <div className="text-xs text-slate-500">Created in My Drive.</div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        onClick={handleCreateSpreadsheet}
                                        className="rounded-full bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                                        disabled={createLoading}
                                    >
                                        <span className="inline-flex items-center gap-2">
                                            <Icon name="sheet" className="h-4 w-4" />
                                            {createLoading ? "Working..." : "Create new spreadsheet"}
                                        </span>
                                    </button>
                                    <button
                                        onClick={handleOpenPicker}
                                        className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                                        disabled={!pickerReady}
                                    >
                                        <span className="inline-flex items-center gap-2">
                                            <Icon name="folder" className="h-4 w-4" />
                                            Pick from Drive
                                        </span>
                                    </button>
                                </div>
                                <div className="flex justify-end gap-2">
                                    <button onClick={() => setExportOpen(false)} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50">Cancel</button>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="grid gap-1.5">
                                    <label className="text-xs font-bold text-slate-600">Selected spreadsheet</label>
                                    <div className="text-sm text-slate-700">
                                        {selectedSheetId ? (selectedSheetName || selectedSheetId) : "None selected"}
                                    </div>
                                </div>
                                <div className="flex justify-between gap-2">
                                    <button
                                        onClick={() => setExportStep(1)}
                                        className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50"
                                    >
                                        Change destination
                                    </button>
                                    <div className="flex gap-2">
                                        <button onClick={() => setExportOpen(false)} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50">Cancel</button>
                                        <button
                                            onClick={handleExportGp}
                                            className="rounded-full bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                                            disabled={!selectedSheetId || exportLoading}
                                        >
                                            <span className="inline-flex items-center gap-2">
                                                <Icon name="upload" className="h-4 w-4" />
                                                {exportLoading ? "Exporting..." : "Export"}
                                            </span>
                                        </button>
                                    </div>
                                </div>
                            </>
                        )}
                    </>
                ) : (
                    <div className="grid gap-3">
                        <div className="text-sm text-slate-500">Sign in to Google to export.</div>
                        <div className="flex justify-end gap-2">
                            <button onClick={() => setExportOpen(false)} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50">Cancel</button>
                            <button onClick={handleGoogleSignIn} className="rounded-full bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900">
                              <span className="inline-flex items-center gap-2">
                                <Icon name="login" className="h-4 w-4" />
                                Sign in
                              </span>
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </Modal>

        <Modal open={mermaidOpen} title="Mermaid Diagram" onClose={() => setMermaidOpen(false)}>
            <div className="grid gap-3">
                <textarea
                    className="min-h-[220px] w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-mono outline-none focus:border-blue-300"
                    value={mermaidCode}
                    readOnly
                />
                <div className="flex justify-end gap-2">
                    <button
                        onClick={() => navigator.clipboard.writeText(mermaidCode)}
                        className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50"
                    >
                        <span className="inline-flex items-center gap-2">
                          <Icon name="copy" className="h-4 w-4" />
                          Copy
                        </span>
                    </button>
                    <button
                        onClick={handleDownloadMermaid}
                        className="rounded-full bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900"
                    >
                        <span className="inline-flex items-center gap-2">
                          <Icon name="download" className="h-4 w-4" />
                          Download .mmd
                        </span>
                    </button>
                </div>
            </div>
        </Modal>
    </div>
  );
}
