"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  applyNodeChanges,
  applyEdgeChanges,
  Handle,
  Position
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { StepNode } from "@/components/StepNode";
import { Icon } from "@/components/Icon";

// --- Custom Nodes ---

function LaneNode({ data }) {
  const label = data?.label || "";
  return (
    <div className="pointer-events-none h-full w-full rounded-2xl border border-slate-200/70 bg-transparent p-3">
      <div className="inline-flex items-center gap-1 rounded-full border border-slate-200/70 bg-white/85 px-2 py-1 text-xs font-extrabold text-slate-500 shadow-sm">
        <Icon name="surface" className="h-3.5 w-3.5" />
        {label}
      </div>
    </div>
  );
}

function GroupNode({ data }) {
  const title = data?.title || "Group";
  const count = data?.count || 0;
  const collapsed = Boolean(data?.collapsed);
  return (
    <div className="h-full w-full rounded-2xl border border-slate-200/70 p-3 shadow-[0_14px_30px_rgba(15,23,42,0.08)]">
      <div className={`absolute inset-0 rounded-2xl bg-white ${collapsed ? "opacity-100" : "opacity-50"}`} />
      <div className="relative">
        <Handle type="target" position={Position.Top} style={{ opacity: 0 }} />
        <Handle type="source" position={Position.Bottom} style={{ opacity: 0 }} />
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="text-xs font-extrabold text-slate-700">{title}</div>
            <span className="rounded-full border border-slate-200/70 bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
              {count}
            </span>
          </div>
          <button
            type="button"
            className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
            onClick={(e) => {
              e.stopPropagation();
              data?.onToggle?.();
            }}
          >
            {collapsed ? "Expand" : "Collapse"}
          </button>
        </div>
      </div>
    </div>
  );
}

const nodeTypes = { stepNode: StepNode, laneNode: LaneNode, groupNode: GroupNode };

// --- Layout Constants ---

const NODE_W = 260;
const NODE_H = 92;
const LANE_MIN_W = 360;
const LANE_GAP = 18;
const PAD_X = 16;
const PAD_Y = 56;
const RANK_SEP = 120;
const INTRA_COL_GAP = 18;

// --- Layout Logic (Exported for re-use if needed, but primarily used internally) ---

function computeRanks(nodeIds, edges) {
  const byId = new Set(nodeIds);
  const indeg = new Map();
  const children = new Map();

  for (const id of nodeIds) {
    indeg.set(id, 0);
    children.set(id, []);
  }

  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    indeg.set(e.target, (indeg.get(e.target) || 0) + 1);
    children.get(e.source)?.push(e.target);
  }

  const q = [];
  const rank = new Map();
  for (const id of nodeIds) {
    if ((indeg.get(id) || 0) === 0) {
      q.push(id);
      rank.set(id, 0);
    }
  }

  while (q.length) {
    const u = q.shift();
    const r = rank.get(u) || 0;
    for (const v of children.get(u) || []) {
      rank.set(v, Math.max(rank.get(v) || 0, r + 1));
      indeg.set(v, (indeg.get(v) || 0) - 1);
      if ((indeg.get(v) || 0) === 0) q.push(v);
    }
  }

  // cycles / disconnected fallback
  for (const id of nodeIds) if (!rank.has(id)) rank.set(id, 0);
  return rank;
}

export function layoutWithLanes(nodes, edges, options = {}) {
  // Filter out non-step nodes (like existing lanes) to re-calculate
  const stepNodes = nodes.filter(n => n.type === 'stepNode');
  const stepIds = stepNodes.map((n) => n.id);
  const rank = computeRanks(stepIds, edges);

  // Grouping
  const getGroup = options.getGroup || ((n) => n.data?.surfaceId || "default");
  const getGroupLabel = options.getGroupLabel || ((g) => g);
  
  const groupsUsed = new Set(stepNodes.map(getGroup));
  const orderedGroups = [...groupsUsed].sort();

  // Pre-group to compute lane widths + per-rank column offsets
  const cellKey = (g, r) => `${g}::${r}`;
  const cellCounts = new Map();
  const cellIndexes = new Map();
  const maxCountPerGroup = new Map();

  for (const n of stepNodes) {
    const g = getGroup(n);
    const r = rank.get(n.id) || 0;
    const key = cellKey(g, r);
    const next = (cellCounts.get(key) || 0) + 1;
    cellCounts.set(key, next);
    maxCountPerGroup.set(g, Math.max(maxCountPerGroup.get(g) || 0, next));
  }

  // reset indexes
  for (const key of cellCounts.keys()) cellIndexes.set(key, 0);

  let maxRank = 0;
  for (const id of stepIds) maxRank = Math.max(maxRank, rank.get(id) || 0);

  // height based on max rank + padding
  const laneHeight = PAD_Y * 2 + (maxRank + 1) * RANK_SEP + NODE_H;

  // Dynamic lane widths
  const laneWidthByGroup = new Map();
  for (const g of orderedGroups) {
    const count = Math.max(1, maxCountPerGroup.get(g) || 1);
    const requiredInner = count * NODE_W + (count - 1) * INTRA_COL_GAP;
    const requiredTotal = requiredInner + PAD_X * 2;
    laneWidthByGroup.set(g, Math.max(LANE_MIN_W, requiredTotal));
  }

  // Compute lane X positions
  const xByGroup = new Map();
  let cursorX = 0;
  for (const g of orderedGroups) {
    xByGroup.set(g, cursorX);
    cursorX += (laneWidthByGroup.get(g) || LANE_MIN_W) + LANE_GAP;
  }

  // Create Lane Nodes
  const laneNodes = orderedGroups.map((g) => {
    const x = xByGroup.get(g) || 0;
    const laneW = laneWidthByGroup.get(g) || LANE_MIN_W;
    return {
      id: `lane_${g}`,
      type: "laneNode",
      data: { label: getGroupLabel(g) },
      position: { x, y: 0 },
      draggable: false,
      selectable: false,
      connectable: false,
      style: { width: laneW, height: laneHeight, zIndex: 0, pointerEvents: "none" }
    };
  });

  // Position Step Nodes
  const laidSteps = stepNodes.map((n) => {
    const g = getGroup(n);
    const baseX = xByGroup.has(g) ? xByGroup.get(g) : cursorX;
    const laneW = laneWidthByGroup.get(g) || LANE_MIN_W;

    const r = rank.get(n.id) || 0;
    const key = cellKey(g, r);
    const idx = cellIndexes.get(key) || 0;
    cellIndexes.set(key, idx + 1);

    const count = cellCounts.get(key) || 1;
    const groupW = count * NODE_W + (count - 1) * INTRA_COL_GAP;
    const startX = baseX + PAD_X + Math.max(0, (laneW - PAD_X * 2 - groupW) / 2);

    const x = startX + idx * (NODE_W + INTRA_COL_GAP);
    const y = PAD_Y + r * RANK_SEP;

    return {
      ...n,
      position: { x, y },
      draggable: false,
      style: { ...(n.style || {}), zIndex: 10 }
    };
  });

  return [...laneNodes, ...laidSteps];
}

function wouldCreateCycle(edges, source, target) {
  const adj = new Map();
  for (const e of edges) {
    if (!adj.has(e.source)) adj.set(e.source, []);
    adj.get(e.source).push(e.target);
  }
  if (!adj.has(source)) adj.set(source, []);
  adj.get(source).push(target);

  const seen = new Set();
  const stack = [target];
  while (stack.length) {
    const u = stack.pop();
    if (u === source) return true;
    if (seen.has(u)) continue;
    seen.add(u);
    for (const v of adj.get(u) || []) stack.push(v);
  }
  return false;
}

// --- Main Graph Component ---

export function Graph({ 
  nodes, 
  edges, 
  onNodesChange, 
  onEdgesChange, 
  onConnect, 
  onNodeClick,
  onPaneClick,
  onDeleteEdge,
  onDeleteNode,
  onUngroupGroup,
  readOnly = false,
  selectedNodeIds
}) {
  const [edgeMenu, setEdgeMenu] = useState(null);
  const [nodeMenu, setNodeMenu] = useState(null);
  const [groupMenu, setGroupMenu] = useState(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState(null);

  // Close menus on outside click
  useEffect(() => {
    if (!edgeMenu && !nodeMenu && !groupMenu) return;
    const onDown = () => {
      setEdgeMenu(null);
      setNodeMenu(null);
      setGroupMenu(null);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [edgeMenu, nodeMenu, groupMenu]);

  // Handle Delete key
  useEffect(() => {
    const onKey = (e) => {
      if (readOnly) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedEdgeId) {
            onDeleteEdge?.(selectedEdgeId);
            setSelectedEdgeId(null);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [readOnly, selectedEdgeId, onDeleteEdge]);


  const handleEdgeContextMenu = useCallback((evt, edge) => {
    if (readOnly) return;
    evt.preventDefault();
    setSelectedEdgeId(edge.id);
    setEdgeMenu({ id: edge.id, x: evt.clientX, y: evt.clientY });
    setNodeMenu(null);
  }, [readOnly]);

  const handleNodeContextMenu = useCallback((evt, node) => {
    if (readOnly) return;
    evt.preventDefault();
    if (node.type === 'groupNode') {
      setGroupMenu({ id: node.id, x: evt.clientX, y: evt.clientY });
      setNodeMenu(null);
      setEdgeMenu(null);
      return;
    }
    if (node.type !== 'stepNode') return;
    onNodeClick?.(node); // Also select it
    setNodeMenu({ id: node.id, x: evt.clientX, y: evt.clientY });
    setEdgeMenu(null);
    setGroupMenu(null);
  }, [readOnly, onNodeClick]);

  const handleConnect = useCallback((params) => {
    if (readOnly) return;
    // Check cycle
    if (wouldCreateCycle(edges, params.source, params.target)) {
        alert("Not allowed: this would create a circular dependency.");
        return;
    }
    onConnect?.(params);
  }, [edges, onConnect, readOnly]);

  return (
    <div className="absolute inset-0">
      <ReactFlow
        nodes={nodes.map((n) => {
            if (!selectedNodeIds || n.type !== "stepNode") return n;
            return { ...n, selected: selectedNodeIds.includes(n.id) };
        })}
        edges={edges.map(e => ({
            ...e,
            selected: e.id === selectedEdgeId,
            interactionWidth: 20,
            style: { ...(e.style || {}), strokeWidth: e.id === selectedEdgeId ? 3 : 2 }
        }))}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        onEdgeClick={(_, e) => !readOnly && setSelectedEdgeId(e.id)}
        onEdgeContextMenu={handleEdgeContextMenu}
        onNodeContextMenu={handleNodeContextMenu}
        onNodeClick={(e, n) => {
            if (n.type === 'laneNode' || n.type === 'groupNode') return;
            onNodeClick?.(n, e);
            setEdgeMenu(null);
            setNodeMenu(null);
            setGroupMenu(null);
        }}
        onPaneClick={(e) => {
            onPaneClick?.(e);
            setSelectedEdgeId(null);
            setEdgeMenu(null);
            setNodeMenu(null);
            setGroupMenu(null);
        }}
        fitView
        nodesDraggable={false} // We rely on auto-layout
        nodesConnectable={!readOnly}
        selectionOnDrag
        panOnDrag={[1, 2]}
        selectionMode="partial"
        proOptions={{ hideAttribution: true }}
      >
        <Background />
        <Controls />
        <MiniMap pannable zoomable />

        {/* Context Menus */}
        {edgeMenu && (
          <div 
            className="fixed z-[9999] min-w-[160px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
            style={{ left: edgeMenu.x, top: edgeMenu.y }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button 
                className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-slate-50"
                onClick={() => {
                    onDeleteEdge?.(edgeMenu.id);
                    setEdgeMenu(null);
                }}
            >
                Delete dependency
            </button>
          </div>
        )}

        {nodeMenu && (
           <div 
            className="fixed z-[9999] min-w-[160px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
            style={{ left: nodeMenu.x, top: nodeMenu.y }}
            onMouseDown={(e) => e.stopPropagation()}
          >
             <button 
                className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-slate-50"
                onClick={() => {
                    onDeleteNode?.(nodeMenu.id);
                    setNodeMenu(null);
                }}
            >
                Delete item
            </button>
          </div>
        )}

        {groupMenu && (
           <div 
            className="fixed z-[9999] min-w-[160px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
            style={{ left: groupMenu.x, top: groupMenu.y }}
            onMouseDown={(e) => e.stopPropagation()}
          >
             <button 
                className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-slate-50"
                onClick={() => {
                    const groupId = groupMenu.id.replace(/^group_/, "");
                    onUngroupGroup?.(groupId);
                    setGroupMenu(null);
                }}
            >
                Ungroup
            </button>
          </div>
        )}

      </ReactFlow>
    </div>
  );
}
