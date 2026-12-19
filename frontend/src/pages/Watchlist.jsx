import { useCallback, useEffect, useState } from "react";
import AppShell from "../components/AppShell";
import { apiFetch, formatDate } from "../utils/api";
import { getUserProfile, supabase } from "../supabaseClient";
import { useToast } from "../components/ToastContext";
import { BanIcon, PlusIcon, TrashIcon, XIcon } from "../components/Icons";

export default function Watchlist() {
  const { toast, confirm } = useToast();
  const [profile, setProfile] = useState(null);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: "",
    phone: "",
    vehicle_no: "",
    reason: "",
    severity: "block",
    scope: "household",
  });

  const load = useCallback(async () => {
    try {
      const [p, res] = await Promise.all([getUserProfile(), apiFetch("/api/watchlist")]);
      setProfile(p);
      setEntries(res.watchlist || []);
      if (p?.role === "guard" || p?.role === "admin") {
        setForm((prev) => ({ ...prev, scope: "community" }));
      }
    } catch (err) {
      toast.error(err.message || "Failed to load watchlist");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
    const sub = supabase
      .channel("watchlist-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "watchlist" }, load)
      .subscribe();
    return () => supabase.removeChannel(sub);
  }, [load]);

  const isStaff = profile?.role === "guard" || profile?.role === "admin";

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.reason.trim()) return;
    setSaving(true);
    try {
      await apiFetch("/api/watchlist", {
        method: "POST",
        body: JSON.stringify(form),
      });
      toast.success("Watchlist rule added");
      setModalOpen(false);
      setForm({
        name: "",
        phone: "",
        vehicle_no: "",
        reason: "",
        severity: "block",
        scope: isStaff ? "community" : "household",
      });
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (entry) => {
    try {
      await apiFetch(`/api/watchlist/${entry.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !entry.is_active }),
      });
      toast.info(entry.is_active ? "Watchlist rule paused" : "Watchlist rule activated");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (entry) => {
    const ok = await confirm({
      title: "Remove Watchlist Entry?",
      message: `Remove ${entry.name} from the security watchlist?`,
      confirmText: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/watchlist/${entry.id}`, { method: "DELETE" });
      toast.success("Watchlist entry removed");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell
      title="Security Watchlist"
      subtitle="Flag or block specific visitors, phone numbers, or vehicles automatically at the gate."
      actions={
        (isStaff || profile?.household_id) && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 shadow-sm"
          >
            <PlusIcon className="w-4 h-4" />
            Add Watchlist Entry
          </button>
        )
      }
    >
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-36 rounded-2xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
          <BanIcon className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-base font-semibold text-slate-800">Watchlist is clear</p>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Add flagged or blocked visitors/vehicles to automatically alert security guards or prevent check-in.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {entries.map((w) => (
            <div
              key={w.id}
              className={`rounded-2xl border bg-white p-5 shadow-xs flex flex-col justify-between ${
                w.is_active ? "border-rose-200/80" : "border-slate-200 opacity-60"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-base text-slate-900">{w.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {w.scope === "community"
                        ? "Community-Wide"
                        : `Flat ${w.household?.flat_no || "Household"}`}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                      w.severity === "block"
                        ? "bg-rose-100 text-rose-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {w.severity === "block" ? "Hard Block" : "Warn Guard"}
                  </span>
                </div>

                <p className="mt-3 text-sm text-slate-700 bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                  {w.reason}
                </p>

                <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
                  {w.phone && <span className="font-mono">{w.phone}</span>}
                  {w.vehicle_no && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-700">
                      {w.vehicle_no}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-slate-400">Added {formatDate(w.created_at)}</p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleActive(w)}
                  className="flex-1 rounded-xl border border-slate-200 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {w.is_active ? "Pause Rule" : "Activate Rule"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(w)}
                  className="rounded-xl border border-slate-200 p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <TrashIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs"
            onClick={() => setModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">Add to Watchlist</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
              >
                <XIcon className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Person / Visitor Name *
                </label>
                <input
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Full name"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Phone (Optional)
                  </label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+91..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Vehicle No
                  </label>
                  <input
                    value={form.vehicle_no}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, vehicle_no: e.target.value.toUpperCase() }))
                    }
                    placeholder="KA-01-XX-0000"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono uppercase outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Enforcement
                  </label>
                  <select
                    value={form.severity}
                    onChange={(e) => setForm((f) => ({ ...f, severity: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="block">Hard Block Entry</option>
                    <option value="warn">Warn Security</option>
                  </select>
                </div>
                {isStaff && (
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                      Scope
                    </label>
                    <select
                      value={form.scope}
                      onChange={(e) => setForm((f) => ({ ...f, scope: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                    >
                      <option value="community">All Community</option>
                      {profile?.household_id && <option value="household">My Household</option>}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Reason *
                </label>
                <textarea
                  rows={2}
                  value={form.reason}
                  onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder="Describe why this person/vehicle is flagged or blocked..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-rose-600 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Add Rule"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
