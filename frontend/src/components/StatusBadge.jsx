const STATUS_STYLES = {
  pending: {
    label: "Pending",
    cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-600/20",
    dot: "bg-amber-500",
  },
  approved: {
    label: "Approved",
    cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20",
    dot: "bg-emerald-500",
  },
  checked_in: {
    label: "Checked In",
    cls: "bg-sky-50 text-sky-700 ring-1 ring-sky-600/20",
    dot: "bg-sky-500",
  },
  checked_out: {
    label: "Checked Out",
    cls: "bg-slate-100 text-slate-600 ring-1 ring-slate-500/20",
    dot: "bg-slate-400",
  },
  denied: {
    label: "Denied",
    cls: "bg-rose-50 text-rose-700 ring-1 ring-rose-600/20",
    dot: "bg-rose-500",
  },
  cancelled: {
    label: "Cancelled",
    cls: "bg-slate-100 text-slate-500 ring-1 ring-slate-400/20",
    dot: "bg-slate-400",
  },
  expired: {
    label: "Expired",
    cls: "bg-slate-100 text-slate-500 ring-1 ring-slate-400/20",
    dot: "bg-slate-400",
  },
  at_gate: {
    label: "At Gate",
    cls: "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600/20",
    dot: "bg-indigo-500",
  },
  collected: {
    label: "Collected",
    cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20",
    dot: "bg-emerald-500",
  },
};

const TYPE_STYLES = {
  guest: { label: "Guest", cls: "bg-indigo-50 text-indigo-700 border-indigo-200/70" },
  delivery: { label: "Delivery", cls: "bg-orange-50 text-orange-700 border-orange-200/70" },
  cab: { label: "Cab", cls: "bg-cyan-50 text-cyan-700 border-cyan-200/70" },
  service: { label: "Service", cls: "bg-violet-50 text-violet-700 border-violet-200/70" },
  contractor: { label: "Contractor", cls: "bg-slate-100 text-slate-700 border-slate-200" },
  other: { label: "Other", cls: "bg-slate-50 text-slate-600 border-slate-200" },
};

export function StatusBadge({ status }) {
  const key = String(status || "").toLowerCase().replace(/-/g, "_");
  const cfg = STATUS_STYLES[key] || {
    label: status ? String(status).replace(/_/g, " ") : "Unknown",
    cls: "bg-slate-100 text-slate-700 ring-1 ring-slate-300",
    dot: "bg-slate-400",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize whitespace-nowrap ${cfg.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

export function VisitorTypeBadge({ type }) {
  const key = String(type || "guest").toLowerCase();
  const cfg = TYPE_STYLES[key] || TYPE_STYLES.guest;
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}
