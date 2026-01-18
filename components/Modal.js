"use client";

function coerceTitle(title) {
  if (title == null) return "";
  const t = typeof title;

  // normal cases
  if (t === "string" || t === "number") return String(title);

  // if someone passed a React element, let it render
  // (React elements are objects too, but they have $$typeof)
  if (t === "object" && title.$$typeof) return title;

  // common "selected item" objects
  if (t === "object") {
    if (title.title) return String(title.title);
    if (title.name) return String(title.name);
    if (title.label) return String(title.label);
    if (title.templateId) return String(title.templateId);
    if (title.id) return String(title.id);
    try {
      return JSON.stringify(title);
    } catch {
      return "[object]";
    }
  }

  return String(title);
}

export function Modal({ open, title, children, onClose, disableClose }) {
  if (!open) return null;

  const safeTitle = coerceTitle(title);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-900/35 backdrop-blur-[2px]"
      onMouseDown={() => !disableClose && onClose?.()}
    >
      <div
        className="w-[min(720px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_20px_60px_rgba(2,6,23,.20)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="text-sm font-extrabold">{safeTitle}</div>
          <button
            className="bg-white px-3 py-1.5 text-sm hover:bg-slate-50"
            onClick={() => !disableClose && onClose?.()}
          >
            ✕
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}
