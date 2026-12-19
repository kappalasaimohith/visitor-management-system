import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AppShell from "../components/AppShell";
import { apiFetch, formatDateTime } from "../utils/api";
import { supabase } from "../supabaseClient";
import { useToast } from "../components/ToastContext";
import { StatusBadge, VisitorTypeBadge } from "../components/StatusBadge";
import PassCardModal from "../components/PassCardModal";
import VisitorDetailModal from "../components/VisitorDetailModal";
import VisitorEditModal from "../components/VisitorEditModal";
import DenyModal from "../components/DenyModal";
import { EditIcon, PlusIcon, QrCodeIcon, RefreshIcon, SearchIcon, TrashIcon } from "../components/Icons";

const STATUS_TABS = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "checked_in", label: "Inside" },
  { key: "checked_out", label: "Checked Out" },
  { key: "denied", label: "Denied" },
];

export default function ResidentVisitorList() {
  const { toast, confirm } = useToast();
  const [visitors, setVisitors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [viewMode, setViewMode] = useState("cards");

  const [passVisitor, setPassVisitor] = useState(null);
  const [detailVisitor, setDetailVisitor] = useState(null);
  const [editVisitor, setEditVisitor] = useState(null);
  const [denyTarget, setDenyTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const fetchVisitors = useCallback(async () => {
    try {
      const res = await apiFetch("/api/visitors?limit=250");
      setVisitors(res.visitors || []);
    } catch (err) {
      toast.error(err.message || "Failed to load visitors");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchVisitors();
    const sub = supabase
      .channel("resident-visitors-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "visitors" }, fetchVisitors)
      .subscribe();
    return () => {
      supabase.removeChannel(sub);
    };
  }, [fetchVisitors]);

  const counts = useMemo(() => {
    const map = { all: visitors.length };
    for (const v of visitors) {
      map[v.status] = (map[v.status] || 0) + 1;
    }
    return map;
  }, [visitors]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visitors.filter((v) => {
      if (statusFilter !== "all" && v.status !== statusFilter) return false;
      if (typeFilter !== "all" && v.visitor_type !== typeFilter) return false;
      if (!q) return true;
      const hay = `${v.name} ${v.purpose || ""} ${v.pass_code || ""} ${v.vehicle_no || ""} ${v.company || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [visitors, query, statusFilter, typeFilter]);

  const handleApprove = async (visitorId) => {
    setBusyId(visitorId);
    try {
      await apiFetch("/api/visitors/approve", {
        method: "POST",
        body: JSON.stringify({ visitorId }),
      });
      toast.success("Visitor approved");
      fetchVisitors();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeny = async (visitorId, reason) => {
    setBusyId(visitorId);
    try {
      await apiFetch("/api/visitors/deny", {
        method: "POST",
        body: JSON.stringify({ visitorId, reason }),
      });
      toast.info("Visitor denied");
      setDenyTarget(null);
      fetchVisitors();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (visitor) => {
    const ok = await confirm({
      title: "Cancel Visitor Pass?",
      message: `Cancel pass ${visitor.pass_code || ""} for ${visitor.name}? They will no longer be able to check in with it.`,
      confirmText: "Cancel Pass",
      danger: true,
    });
    if (!ok) return;

    setBusyId(visitor.id);
    try {
      await apiFetch("/api/visitors/cancel", {
        method: "POST",
        body: JSON.stringify({ visitorId: visitor.id }),
      });
      toast.info("Pass cancelled");
      fetchVisitors();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (visitor) => {
    const ok = await confirm({
      title: "Delete Visitor Entry?",
      message: `Permanently remove ${visitor.name} from your visitor list?`,
      confirmText: "Delete",
      danger: true,
    });
    if (!ok) return;

    setBusyId(visitor.id);
    try {
      await apiFetch("/api/visitors/delete", {
        method: "POST",
        body: JSON.stringify({ visitorId: visitor.id }),
      });
      toast.success("Visitor entry deleted");
      fetchVisitors();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell
      title="My Visitors"
      subtitle="Approve walk-ins, share digital gate passes, and review past visits."
      actions={
        <>
          <button
            type="button"
            onClick={fetchVisitors}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshIcon className="w-4 h-4" />
            Refresh
          </button>
          <Link
            to="/visitor"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm"
          >
            <PlusIcon className="w-4 h-4" />
            New Pass
          </Link>
        </>
      }
    >
      {/* Filters Toolbar */}
      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setStatusFilter(t.key)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                statusFilter === t.key
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {t.label}
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                  statusFilter === t.key ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {counts[t.key] || 0}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
          <div className="flex flex-1 gap-2 max-w-xl">
            <div className="relative flex-1">
              <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, purpose, pass code, vehicle..."
                className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-4 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-400"
            >
              <option value="all">All Types</option>
              <option value="guest">Guest</option>
              <option value="delivery">Delivery</option>
              <option value="cab">Cab</option>
              <option value="service">Service</option>
              <option value="contractor">Contractor</option>
            </select>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 self-start">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                viewMode === "cards" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                viewMode === "table" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Table
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-44 rounded-2xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
          <p className="text-base font-semibold text-slate-800">No matching visitors</p>
          <p className="text-sm text-slate-500 mt-1">
            Adjust your filters or create a new visitor pass.
          </p>
        </div>
      ) : viewMode === "table" ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Visitor
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Type
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Pass Code
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Status
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Requested
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((v) => (
                  <tr
                    key={v.id}
                    onClick={() => setDetailVisitor(v)}
                    className="cursor-pointer hover:bg-slate-50/80 transition"
                  >
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-900">{v.name}</p>
                      <p className="text-xs text-slate-500">{v.purpose || "—"}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <VisitorTypeBadge type={v.visitor_type} />
                    </td>
                    <td className="px-4 py-3.5">
                      {v.pass_code && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPassVisitor(v);
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-1 font-mono text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          <QrCodeIcon className="w-3.5 h-3.5" />
                          {v.pass_code}
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={v.status} />
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(v.created_at)}
                    </td>
                    <td
                      className="px-4 py-3.5 text-right space-x-2 whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {v.status === "pending" && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === v.id}
                            onClick={() => handleApprove(v.id)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyId === v.id}
                            onClick={() => setDenyTarget(v)}
                            className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                          >
                            Deny
                          </button>
                        </>
                      )}
                      {v.status === "approved" && (
                        <button
                          type="button"
                          disabled={busyId === v.id}
                          onClick={() => handleCancel(v)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                      )}
                      {["pending", "approved"].includes(v.status) && (
                        <button
                          type="button"
                          onClick={() => setEditVisitor(v)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"
                          title="Edit"
                        >
                          <EditIcon className="w-4 h-4" />
                        </button>
                      )}
                      {["pending", "denied", "cancelled", "expired"].includes(v.status) && (
                        <button
                          type="button"
                          disabled={busyId === v.id}
                          onClick={() => handleDelete(v)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete"
                        >
                          <TrashIcon className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((v) => {
            const canDelete = ["pending", "denied", "cancelled", "expired"].includes(v.status);
            return (
              <div
                key={v.id}
                onClick={() => setDetailVisitor(v)}
                className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between shadow-xs hover:border-indigo-300 hover:shadow-md transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-bold text-base text-slate-900 truncate">{v.name}</h3>
                      <p className="text-sm text-slate-500 mt-0.5 line-clamp-1">
                        {v.purpose || "Visit"}
                        {v.company ? ` • ${v.company}` : ""}
                      </p>
                    </div>
                    <StatusBadge status={v.status} />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <VisitorTypeBadge type={v.visitor_type} />
                    {v.pass_code && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPassVisitor(v);
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        <QrCodeIcon className="w-3.5 h-3.5" />
                        {v.pass_code}
                      </button>
                    )}
                    {v.vehicle_no && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                        {v.vehicle_no}
                      </span>
                    )}
                  </div>

                  <p className="mt-3 text-xs text-slate-400">
                    Created {formatDateTime(v.created_at)}
                  </p>
                </div>

                {(v.status === "pending" || v.status === "approved" || canDelete) && (
                  <div
                    className="mt-4 pt-3.5 border-t border-slate-100 flex items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {v.status === "pending" && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === v.id}
                          onClick={() => handleApprove(v.id)}
                          className="flex-1 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === v.id}
                          onClick={() => setDenyTarget(v)}
                          className="flex-1 rounded-xl bg-rose-600 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition"
                        >
                          Deny
                        </button>
                      </>
                    )}
                    {v.status === "approved" && (
                      <button
                        type="button"
                        disabled={busyId === v.id}
                        onClick={() => handleCancel(v)}
                        className="flex-1 rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                      >
                        Cancel Pass
                      </button>
                    )}
                    {["pending", "approved"].includes(v.status) && (
                      <button
                        type="button"
                        onClick={() => setEditVisitor(v)}
                        className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 transition"
                        title="Edit / Reschedule"
                      >
                        <EditIcon className="w-4 h-4" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        disabled={busyId === v.id}
                        onClick={() => handleDelete(v)}
                        className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition"
                        title="Delete entry"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <PassCardModal visitor={passVisitor} onClose={() => setPassVisitor(null)} />
      <VisitorDetailModal
        visitor={detailVisitor}
        onClose={() => setDetailVisitor(null)}
        onShowPass={(v) => {
          setDetailVisitor(null);
          setPassVisitor(v);
        }}
      />
      <VisitorEditModal
        visitor={editVisitor}
        role="resident"
        onClose={() => setEditVisitor(null)}
        onSaved={fetchVisitors}
      />
      <DenyModal
        visitor={denyTarget}
        onClose={() => setDenyTarget(null)}
        onConfirm={handleDeny}
        loading={Boolean(busyId)}
      />
    </AppShell>
  );
}
