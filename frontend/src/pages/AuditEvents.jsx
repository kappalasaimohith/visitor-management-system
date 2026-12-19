import { useCallback, useEffect, useMemo, useState } from "react";
import AppShell from "../components/AppShell";
import { apiFetch, formatDateTime } from "../utils/api";
import { supabase } from "../supabaseClient";
import { useToast } from "../components/ToastContext";
import { DownloadIcon, RefreshIcon, SearchIcon, XIcon } from "../components/Icons";

const EVENT_COLORS = {
  create: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  approval: "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200",
  deny: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
  checkin: "bg-sky-50 text-sky-700 ring-1 ring-sky-200",
  checkout: "bg-slate-100 text-slate-700 ring-1 ring-slate-300",
  cancel: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  delete: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
  broadcast: "bg-violet-50 text-violet-700 ring-1 ring-violet-200",
};

export default function AuditEvents() {
  const { toast } = useToast();
  const [events, setEvents] = useState([]);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState(null);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const json = await apiFetch("/api/events?limit=250");
      const raw = json.events || [];

      const actorIds = [...new Set(raw.map((r) => r.actor_user_id).filter(Boolean))];
      const subjectIds = [...new Set(raw.map((r) => r.subject_id).filter(Boolean))];

      const [usersRes, visitorsRes] = await Promise.all([
        actorIds.length
          ? supabase.from("users").select("id, display_name").in("id", actorIds)
          : Promise.resolve({ data: [] }),
        subjectIds.length
          ? supabase.from("visitors").select("id, name").in("id", subjectIds)
          : Promise.resolve({ data: [] }),
      ]);

      const usersMap = Object.fromEntries((usersRes.data || []).map((u) => [u.id, u.display_name]));
      const visitorsMap = Object.fromEntries((visitorsRes.data || []).map((v) => [v.id, v.name]));

      setEvents(
        raw.map((e) => ({
          ...e,
          actorName: (e.actor_user_id && usersMap[e.actor_user_id]) || e.payload?.actorName || "System",
          subjectName:
            (e.subject_id && visitorsMap[e.subject_id]) ||
            e.payload?.visitor?.name ||
            e.payload?.title ||
            e.payload?.name ||
            "—",
        }))
      );
    } catch (err) {
      toast.error(err.message || "Failed to fetch audit trail");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchEvents();
    const sub = supabase
      .channel("audit-events-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "events" }, fetchEvents)
      .subscribe();
    return () => supabase.removeChannel(sub);
  }, [fetchEvents]);

  const eventTypes = useMemo(() => {
    const set = new Set(events.map((e) => e.type).filter(Boolean));
    return ["all", ...Array.from(set)];
  }, [events]);

  const renderDetails = (e) => {
    if (!e.payload) return "—";
    const t = String(e.type || "").toLowerCase();
    if (t === "create") return e.payload.visitor?.purpose || "Visitor created";
    if (t === "approval") return `Approved (was ${e.payload.prevStatus || "pending"})`;
    if (t === "deny") return `Denied: ${e.payload.reason || "No reason recorded"}`;
    if (t === "checkin") return "Checked in at gate";
    if (t === "checkout") return "Checked out from gate";
    if (t === "broadcast") return e.payload.title || "Community broadcast sent";
    return e.payload.reason || e.payload.note || JSON.stringify(e.payload);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((e) => {
      if (typeFilter !== "all" && e.type !== typeFilter) return false;
      if (!q) return true;
      const hay = `${e.type} ${e.actorName} ${e.subjectName} ${renderDetails(e)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [events, query, typeFilter]);

  const exportCsv = () => {
    const header = ["Timestamp", "Action", "Actor", "Subject", "Details"];
    const rows = filtered.map((e) => [
      new Date(e.created_at || e.ts).toISOString(),
      e.type,
      e.actorName,
      e.subjectName,
      renderDetails(e),
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gateflow-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Audit log exported to CSV");
  };

  return (
    <AppShell
      title="Security Audit Log"
      subtitle="Immutable ledger of approvals, gate check-ins, broadcasts, and role updates."
      actions={
        <>
          <button
            type="button"
            onClick={fetchEvents}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshIcon className="w-4 h-4" />
            Refresh
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <DownloadIcon className="w-4 h-4" />
            Export CSV
          </button>
        </>
      }
    >
      <div className="mb-5 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search actor, visitor, action, or details..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-4 py-2 text-sm outline-none focus:border-indigo-400"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-400"
        >
          {eventTypes.map((t) => (
            <option key={t} value={t}>
              {t === "all" ? "All Event Types" : t}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading audit trail...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
          <p className="text-base font-semibold text-slate-800">No audit events match</p>
          <p className="text-sm text-slate-500 mt-1">Try adjusting your search or filter.</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Timestamp
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Action
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Actor
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Subject
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Details
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((e) => (
                  <tr
                    key={e.id}
                    onClick={() => setSelectedEvent(e)}
                    className="cursor-pointer hover:bg-slate-50 transition"
                  >
                    <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(e.created_at || e.ts)}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          EVENT_COLORS[String(e.type || "").toLowerCase()] ||
                          "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {e.type}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-900 whitespace-nowrap">
                      {e.actorName}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 whitespace-nowrap">{e.subjectName}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-500 max-w-xs truncate">
                      {renderDetails(e)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-slate-50 px-5 py-2.5 border-t border-slate-100 text-xs text-slate-500">
            Showing {filtered.length} of {events.length} events (click any row to inspect payload)
          </div>
        </div>
      )}

      {selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs"
            onClick={() => setSelectedEvent(null)}
          />
          <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-slate-900">
                Event Details — <span className="font-mono">{selectedEvent.type}</span>
              </h3>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
              >
                <XIcon className="w-5 h-5" />
              </button>
            </div>
            <pre className="rounded-xl bg-slate-950 text-slate-100 p-4 text-xs font-mono overflow-x-auto max-h-80">
              {JSON.stringify(selectedEvent, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </AppShell>
  );
}
