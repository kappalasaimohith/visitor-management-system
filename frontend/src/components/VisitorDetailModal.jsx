import {
  AlertTriangleIcon,
  CarIcon,
  ClockIcon,
  PhoneIcon,
  QrCodeIcon,
  UsersIcon,
  XIcon,
} from "./Icons";
import { StatusBadge, VisitorTypeBadge } from "./StatusBadge";
import { formatDateTime } from "../utils/api";

export default function VisitorDetailModal({ visitor, onClose, onShowPass }) {
  if (!visitor) return null;

  const timeline = [
    {
      label: visitor.is_walkin ? "Logged at Gate (Walk-in)" : "Pass Requested",
      ts: visitor.created_at,
      actor: visitor.created_by_name,
      done: Boolean(visitor.created_at),
    },
    visitor.status === "denied"
      ? {
          label: "Entry Denied",
          ts: visitor.denied_at || visitor.updated_at,
          detail: visitor.denied_reason,
          done: true,
          danger: true,
        }
      : {
          label: visitor.is_preapproved ? "Pre-Approved" : "Approved",
          ts: visitor.approved_at,
          actor: visitor.approved_by_name,
          done: Boolean(visitor.approved_at),
        },
    {
      label: "Checked In at Gate",
      ts: visitor.checked_in_at,
      actor: visitor.checked_in_by_name,
      done: Boolean(visitor.checked_in_at),
    },
    {
      label: "Checked Out",
      ts: visitor.checked_out_at,
      actor: visitor.checked_out_by_name,
      done: Boolean(visitor.checked_out_at),
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900">{visitor.name}</h3>
              <StatusBadge status={visitor.status} />
              <VisitorTypeBadge type={visitor.visitor_type} />
            </div>
            <p className="text-sm text-slate-500 mt-1">
              {visitor.purpose || "General Visit"}
              {visitor.company ? ` • ${visitor.company}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Quick details grid */}
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <span className="text-xs text-slate-400 block">Host Flat</span>
              <span className="font-semibold text-slate-900">
                {visitor.host_household?.flat_no || "—"}
              </span>
              {visitor.host_household?.name && (
                <span className="block text-xs text-slate-500 truncate">
                  {visitor.host_household.name}
                </span>
              )}
            </div>

            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <span className="text-xs text-slate-400 block">Gate Pass Code</span>
              <div className="flex items-center justify-between gap-2 mt-0.5">
                <span className="font-mono font-bold text-indigo-700 tracking-wider">
                  {visitor.pass_code || "—"}
                </span>
                {onShowPass && visitor.pass_code && (
                  <button
                    type="button"
                    onClick={() => onShowPass(visitor)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
                  >
                    <QrCodeIcon className="w-3.5 h-3.5" />
                    Pass
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100 flex items-center gap-2.5">
              <PhoneIcon className="w-4 h-4 text-slate-400 shrink-0" />
              <div className="min-w-0">
                <span className="text-xs text-slate-400 block">Phone</span>
                {visitor.phone ? (
                  <a href={`tel:${visitor.phone}`} className="font-medium text-slate-900 hover:text-indigo-600">
                    {visitor.phone}
                  </a>
                ) : (
                  <span className="text-slate-500">Not provided</span>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100 flex items-center gap-2.5">
              <CarIcon className="w-4 h-4 text-slate-400 shrink-0" />
              <div className="min-w-0">
                <span className="text-xs text-slate-400 block">Vehicle / Group</span>
                <span className="font-medium text-slate-900">
                  {visitor.vehicle_no || "Walk-in"}
                  {visitor.guest_count > 1 ? ` • ${visitor.guest_count} guests` : ""}
                </span>
              </div>
            </div>
          </div>

          {(visitor.scheduled_from || visitor.scheduled_to) && (
            <div className="flex items-center gap-2.5 rounded-xl bg-indigo-50/60 border border-indigo-100 px-3.5 py-2.5 text-xs text-indigo-900">
              <ClockIcon className="w-4 h-4 text-indigo-600 shrink-0" />
              <div>
                Scheduled: <strong>{formatDateTime(visitor.scheduled_from)}</strong>
                {visitor.scheduled_to ? ` → ${formatDateTime(visitor.scheduled_to)}` : ""}
              </div>
            </div>
          )}

          {visitor.denied_reason && (
            <div className="flex items-start gap-2.5 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-3 text-sm text-rose-800">
              <AlertTriangleIcon className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-xs uppercase tracking-wider text-rose-700">Denial Reason</p>
                <p className="mt-0.5">{visitor.denied_reason}</p>
              </div>
            </div>
          )}

          {visitor.notes && (
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 text-xs text-slate-600">
              <span className="font-semibold text-slate-700">Notes: </span>
              {visitor.notes}
            </div>
          )}

          {/* Lifecycle Timeline */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
              <UsersIcon className="w-3.5 h-3.5" />
              Visit Timeline
            </h4>
            <ol className="space-y-3 border-l-2 border-slate-200 ml-2 pl-4">
              {timeline.map((step, idx) => (
                <li key={idx} className="relative">
                  <span
                    className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white ${
                      step.danger
                        ? "bg-rose-500"
                        : step.done
                        ? "bg-indigo-600"
                        : "bg-slate-200"
                    }`}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <p className={`text-sm font-medium ${step.done ? "text-slate-900" : "text-slate-400"}`}>
                      {step.label}
                    </p>
                    <span className="text-xs text-slate-500">
                      {step.ts ? formatDateTime(step.ts) : "Pending"}
                    </span>
                  </div>
                  {step.actor && <p className="text-xs text-slate-500">By {step.actor}</p>}
                  {step.detail && <p className="text-xs text-rose-600 mt-0.5">{step.detail}</p>}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
