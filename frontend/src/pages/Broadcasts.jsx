import { useCallback, useEffect, useMemo, useState } from "react";
import AppShell from "../components/AppShell";
import { apiFetch, formatDate, formatDateTime } from "../utils/api";
import { getUserProfile, supabase } from "../supabaseClient";
import { useToast } from "../components/ToastContext";
import { MegaphoneIcon, TrashIcon } from "../components/Icons";

const CATEGORIES = [
  { value: "all", label: "All" },
  { value: "emergency", label: "Emergency" },
  { value: "security", label: "Security" },
  { value: "maintenance", label: "Maintenance" },
  { value: "general", label: "General" },
];

export default function Broadcasts() {
  const { toast, confirm } = useToast();
  const [broadcasts, setBroadcasts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [catFilter, setCatFilter] = useState("all");

  const [form, setForm] = useState({
    title: "",
    message: "",
    category: "general",
    expires_at: "",
    is_urgent: false,
  });

  const load = useCallback(async () => {
    try {
      const [p, res] = await Promise.all([
        getUserProfile(),
        apiFetch("/api/broadcasts?limit=50"),
      ]);
      setIsAdmin(p?.role === "admin");
      setBroadcasts(res.broadcasts || []);
    } catch (err) {
      toast.error(err.message || "Failed to load announcements");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
    const sub = supabase
      .channel("broadcasts-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "broadcasts" }, load)
      .subscribe();
    return () => supabase.removeChannel(sub);
  }, [load]);

  const filtered = useMemo(() => {
    if (catFilter === "all") return broadcasts;
    return broadcasts.filter((b) => (b.category || "general") === catFilter);
  }, [broadcasts, catFilter]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.message.trim()) return;
    setPosting(true);
    try {
      await apiFetch("/api/broadcasts", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
        }),
      });
      toast.success("Announcement published to all residents & guards");
      setForm({ title: "", message: "", category: "general", expires_at: "", is_urgent: false });
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPosting(false);
    }
  };

  const handleDelete = async (id) => {
    const ok = await confirm({
      title: "Delete Announcement?",
      message: "Remove this announcement for all community members?",
      confirmText: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/broadcasts/${id}`, { method: "DELETE" });
      toast.success("Announcement deleted");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell
      title="Community Announcements"
      subtitle="Official society updates, security bulletins, and maintenance schedules."
    >
      <div className="max-w-4xl space-y-6">
        {isAdmin && (
          <form
            onSubmit={handleCreate}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">Publish New Broadcast</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Title *
                </label>
                <input
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Scheduled Elevator Maintenance"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-400"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Category
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                >
                  <option value="general">General</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="security">Security</option>
                  <option value="emergency">Emergency</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Message *
              </label>
              <textarea
                rows={3}
                value={form.message}
                onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                placeholder="Write clear instructions or announcement details..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400"
                required
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_urgent}
                    onChange={(e) => setForm((f) => ({ ...f, is_urgent: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-rose-600"
                  />
                  Mark as Urgent Banner
                </label>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>Expires (optional):</span>
                  <input
                    type="datetime-local"
                    value={form.expires_at}
                    onChange={(e) => setForm((f) => ({ ...f, expires_at: e.target.value }))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={posting}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {posting ? "Publishing..." : "Publish Broadcast"}
              </button>
            </div>
          </form>
        )}

        {/* Filter pills */}
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => setCatFilter(c.value)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                catFilter === c.value
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-28 rounded-2xl border border-slate-200 bg-white animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
            <MegaphoneIcon className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-base font-semibold text-slate-800">No announcements yet</p>
            <p className="text-sm text-slate-500 mt-1">Updates from management will appear here.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((b) => {
              const expired = b.expires_at && new Date(b.expires_at).getTime() < Date.now();
              return (
                <div
                  key={b.id}
                  className={`rounded-2xl border p-5 shadow-xs ${
                    b.is_urgent
                      ? "border-rose-200 bg-rose-50/40"
                      : "border-slate-200 bg-white"
                  } ${expired ? "opacity-65" : ""}`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        {b.is_urgent && (
                          <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                            Urgent
                          </span>
                        )}
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-700">
                          {b.category || "general"}
                        </span>
                        {expired && (
                          <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            Expired
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-slate-900">{b.title}</h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-slate-400">{formatDate(b.created_at)}</span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDelete(b.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete broadcast"
                        >
                          <TrashIcon className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="mt-2 text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {b.message}
                  </p>

                  <div className="mt-3 pt-3 border-t border-slate-100/80 flex justify-between text-xs text-slate-400">
                    <span>Posted by {b.created_by_name || "Admin"}</span>
                    {b.expires_at && <span>Expires {formatDateTime(b.expires_at)}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
