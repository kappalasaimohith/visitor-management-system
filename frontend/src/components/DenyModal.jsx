import { useState } from "react";
import { XIcon } from "./Icons";

const QUICK_REASONS = [
  "Not expected today",
  "Wrong flat / household",
  "Please reschedule visit",
  "Unrecognized visitor",
];

export default function DenyModal({ visitor, onClose, onConfirm, loading }) {
  const [reason, setReason] = useState("");

  if (!visitor) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onConfirm(visitor.id, reason.trim() || "Denied by host/security");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Deny Entry Request</h3>
            <p className="text-sm text-slate-500 mt-0.5">
              Provide a reason for denying <span className="font-medium text-slate-800">{visitor.name}</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
          >
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReason(r)}
                className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
                  reason === r
                    ? "bg-rose-50 border-rose-300 text-rose-700"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Reason (logged to audit trail)
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional note for security & resident log..."
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-rose-300 focus:ring-4 focus:ring-rose-50"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {loading ? "Denying..." : "Deny Visitor"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
