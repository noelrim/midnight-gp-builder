"use client";

import { Handle, Position } from "@xyflow/react";
import { Icon } from "@/components/Icon";

export function StepNode({ data, selected }) {
  const { title, actorLabel, actorBadgeClass, actorIconName } = data || {};
  const iconName = actorIconName || (actorLabel === "Scenario" ? "scenario" : "actor");

  return (
    <div
      className={`relative flex flex-col gap-2 p-3 ${
        selected ? "ring-2 ring-blue-400 ring-offset-2 ring-offset-white" : ""
      }`}
    >
      {/* Title */}
      <div className="text-[13px] font-extrabold leading-snug text-slate-900">{title}</div>

      {/* Primary actor */}
      {actorLabel ? (
        <div>
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${actorBadgeClass || "border-blue-200 bg-blue-50 text-blue-700"}`}>
            <Icon name={iconName} className="h-3.5 w-3.5" />
            {actorLabel}
          </span>
        </div>
      ) : null}

      {/* Handles: target top, source bottom */}
      <Handle
        type="target"
        position={Position.Top}
        className="!h-2.5 !w-2.5 !rounded-full !border-2 !border-slate-300"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2.5 !w-2.5 !rounded-full !border-2 !border-blue-500"
      />
    </div>
  );
}
