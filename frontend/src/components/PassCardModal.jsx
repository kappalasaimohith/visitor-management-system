import { useMemo, useState } from "react";
import { CheckIcon, CopyIcon, PrinterIcon, QrCodeIcon, XIcon } from "./Icons";
import { StatusBadge, VisitorTypeBadge } from "./StatusBadge";
import { formatDateTime } from "../utils/api";
import { useToast } from "./ToastContext";

function DeterministicQrSvg({ value }) {
  const matrix = useMemo(() => {
    const size = 11;
    const grid = [];
    const str = String(value || "GATEFLOW");
    let seed = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
      seed ^= str.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    const isFinder = (r, c) =>
      (r < 3 && c < 3) || (r < 3 && c >= size - 3) || (r >= size - 3 && c < 3);

    for (let r = 0; r < size; r += 1) {
      const row = [];
      for (let c = 0; c < size; c += 1) {
        if (isFinder(r, c)) {
          row.push(true);
        } else {
          seed ^= (r * 31 + c * 17) + 1;
          seed = Math.imul(seed, 16777619);
          row.push((seed >>> 0) % 2 === 0);
        }
      }
      grid.push(row);
    }
    return grid;
  }, [value]);

  return (
    <svg viewBox="0 0 11 11" className="w-24 h-24 rounded-lg bg-white p-1.5 border border-slate-200">
      {matrix.map((row, r) =>
        row.map((filled, c) =>
          filled ? <rect key={`${r}-${c}`} x={c} y={r} width={0.92} height={0.92} rx={0.18} fill="#0f172a" /> : null
        )
      )}
    </svg>
  );
}

export default function PassCardModal({ visitor, onClose }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  if (!visitor) return null;

  const passCode = visitor.pass_code || "PENDING";
  const flatLabel = visitor.host_household?.flat_no || visitor.household?.flat_no || "Community Gate";
  const householdName = visitor.host_household?.name || visitor.household?.name || "Resident Host";

  const copyPassCode = async () => {
    try {
      await navigator.clipboard.writeText(passCode);
      setCopied(true);
      toast.success(`Pass code ${passCode} copied to clipboard`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy pass code");
    }
  };

  const copyInviteText = async () => {
    const lines = [
      `GateFlow Digital Entry Pass`,
      `Visitor: ${visitor.name}`,
      `Host: ${householdName} (${flatLabel})`,
      `Gate Pass Code: ${passCode}`,
      visitor.scheduled_from ? `Valid From: ${formatDateTime(visitor.scheduled_from)}` : null,
      visitor.scheduled_to ? `Valid Until: ${formatDateTime(visitor.scheduled_to)}` : null,
      `Present this code to security at the gate.`,
    ]
      .filter(Boolean)
      .join("\n");

    try {
      await navigator.clipboard.writeText(lines);
      toast.success("Visitor invite copied — ready to share!");
    } catch {
      toast.error("Could not copy invite text");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-xs no-print" onClick={onClose} />

      <div className="printable-pass relative z-10 w-full max-w-md rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Top gradient ticket header */}
        <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 px-6 py-5 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
                <QrCodeIcon className="w-5 h-5 text-indigo-200" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-indigo-200">
                  GateFlow Entry Pass
                </p>
                <h3 className="text-lg font-bold tracking-tight">{visitor.name}</h3>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="no-print rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition"
              aria-label="Close pass modal"
            >
              <XIcon className="w-5 h-5" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <StatusBadge status={visitor.status || "approved"} />
            <VisitorTypeBadge type={visitor.visitor_type} />
            {visitor.guest_count > 1 && (
              <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white">
                +{visitor.guest_count - 1} guests
              </span>
            )}
          </div>
        </div>

        {/* Pass code & QR */}
        <div className="p-6">
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/50 p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                Gate Verification Code
              </p>
              <div className="mt-1 flex items-center gap-2">
                <span className="font-mono text-3xl font-bold tracking-[0.2em] text-slate-900">
                  {passCode}
                </span>
              </div>
              <button
                type="button"
                onClick={copyPassCode}
                className="no-print mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white border border-indigo-200 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50 transition"
              >
                {copied ? <CheckIcon className="w-3.5 h-3.5" /> : <CopyIcon className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy Code"}
              </button>
            </div>
            <DeterministicQrSvg value={`${visitor.id || ""}-${passCode}`} />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Destination</p>
              <p className="mt-0.5 font-semibold text-slate-900">{flatLabel}</p>
              <p className="text-xs text-slate-500 truncate">{householdName}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Purpose</p>
              <p className="mt-0.5 font-semibold text-slate-900 truncate">{visitor.purpose || "Visit"}</p>
              {visitor.vehicle_no && (
                <p className="text-xs font-mono text-slate-600 mt-0.5">{visitor.vehicle_no}</p>
              )}
            </div>
          </div>

          {(visitor.scheduled_from || visitor.scheduled_to) && (
            <div className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2.5 border border-slate-100 text-xs text-slate-600 flex justify-between gap-2">
              <span>From: <strong className="text-slate-800">{formatDateTime(visitor.scheduled_from)}</strong></span>
              {visitor.scheduled_to && (
                <span>To: <strong className="text-slate-800">{formatDateTime(visitor.scheduled_to)}</strong></span>
              )}
            </div>
          )}

          <div className="no-print mt-6 flex gap-2.5">
            <button
              type="button"
              onClick={copyInviteText}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition shadow-sm"
            >
              <CopyIcon className="w-4 h-4" />
              Share Invite
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <PrinterIcon className="w-4 h-4" />
              Print
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
