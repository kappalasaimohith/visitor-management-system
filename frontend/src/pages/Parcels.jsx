import { useCallback, useEffect, useMemo, useState } from "react";
import AppShell from "../components/AppShell";
import { apiFetch, formatDateTime } from "../utils/api";
import { getUserProfile, supabase } from "../supabaseClient";
import { useToast } from "../components/ToastContext";
import { StatusBadge } from "../components/StatusBadge";
import { PackageIcon, PlusIcon, SearchIcon, XIcon } from "../components/Icons";

const CARRIER_PRESETS = ["Amazon", "Flipkart", "BlueDart", "DTDC", "Swiggy Instamart", "FedEx"];

export default function Parcels() {
  const { toast } = useToast();
  const [profile, setProfile] = useState(null);
  const [parcels, setParcels] = useState([]);
  const [households, setHouseholds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("at_gate"); // at_gate | collected | all
  const [query, setQuery] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    household_id: "",
    carrier: "Amazon",
    recipient_name: "",
    tracking_no: "",
    parcel_count: 1,
    notes: "",
  });

  const load = useCallback(async () => {
    try {
      const prof = await getUserProfile();
      setProfile(prof);
      const [parRes, hhRes] = await Promise.all([
        apiFetch("/api/parcels"),
        prof?.role === "guard" || prof?.role === "admin"
          ? apiFetch("/api/households").catch(() => ({ households: [] }))
          : Promise.resolve({ households: [] }),
      ]);
      setParcels(parRes.parcels || []);
      const hhList = hhRes.households || [];
      setHouseholds(hhList);
      setForm((prev) => ({ ...prev, household_id: prev.household_id || hhList[0]?.id || "" }));
    } catch (err) {
      toast.error(err.message || "Failed to load parcels");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
    const sub = supabase
      .channel("parcels-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "parcels" }, load)
      .subscribe();
    return () => supabase.removeChannel(sub);
  }, [load]);

  const role = profile?.role || "resident";
  const canLog = role === "guard" || role === "admin";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return parcels.filter((p) => {
      if (filter !== "all" && p.status !== filter) return false;
      if (!q) return true;
      const hay = `${p.carrier} ${p.recipient_name || ""} ${p.tracking_no || ""} ${
        p.household?.flat_no || ""
      }`.toLowerCase();
      return hay.includes(q);
    });
  }, [parcels, filter, query]);

  const handleLogParcel = async (e) => {
    e.preventDefault();
    if (!form.household_id || !form.carrier.trim()) {
      toast.error("Flat and carrier are required.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/api/parcels", {
        method: "POST",
        body: JSON.stringify(form),
      });
      toast.success("Parcel logged & resident notified");
      setModalOpen(false);
      setForm((prev) => ({
        ...prev,
        recipient_name: "",
        tracking_no: "",
        parcel_count: 1,
        notes: "",
      }));
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCollect = async (id) => {
    try {
      await apiFetch(`/api/parcels/${id}/collect`, { method: "POST" });
      toast.success("Parcel marked as collected");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell
      title="Parcels Desk"
      subtitle="Track packages left at the security desk and confirm pickups."
      actions={
        canLog && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm"
          >
            <PlusIcon className="w-4 h-4" />
            Log Parcel at Gate
          </button>
        )
      }
    >
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex gap-1.5">
          {[
            { id: "at_gate", label: "Waiting at Gate" },
            { id: "collected", label: "Collected" },
            { id: "all", label: "All Parcels" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                filter === tab.id
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search carrier, flat, tracking..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-4 py-2 text-sm outline-none focus:border-indigo-400"
          />
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-36 rounded-2xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
          <PackageIcon className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-base font-semibold text-slate-800">No parcels in this view</p>
          <p className="text-sm text-slate-500 mt-1">
            {canLog
              ? "Log incoming deliveries left at the security desk."
              : "Packages dropped off for your flat at the gate will appear here."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-base text-slate-900">{p.carrier}</h3>
                    <p className="text-sm text-slate-500">
                      {p.recipient_name || p.household?.name || "Resident"}
                      {p.parcel_count > 1 ? ` • ${p.parcel_count} items` : ""}
                    </p>
                  </div>
                  {p.household?.flat_no && (
                    <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold text-white">
                      {p.household.flat_no}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <StatusBadge status={p.status} />
                  {p.tracking_no && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                      #{p.tracking_no}
                    </span>
                  )}
                </div>

                {p.notes && <p className="mt-2.5 text-xs text-slate-500">{p.notes}</p>}

                <p className="mt-3 text-xs text-slate-400">
                  {p.status === "collected" && p.collected_at
                    ? `Collected ${formatDateTime(p.collected_at)}`
                    : `Received ${formatDateTime(p.received_at || p.created_at)}`}
                </p>
              </div>

              {p.status === "at_gate" && (
                <div className="mt-4 pt-3.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleCollect(p.id)}
                    className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                  >
                    Mark as Collected
                  </button>
                </div>
              )}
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
              <h3 className="text-lg font-bold text-slate-900">Log Gate Parcel</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
              >
                <XIcon className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleLogParcel} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Destination Flat *
                </label>
                <select
                  value={form.household_id}
                  onChange={(e) => setForm((f) => ({ ...f, household_id: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  required
                >
                  {households.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.flat_no ? `${h.flat_no} — ` : ""}
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Carrier *
                </label>
                <input
                  value={form.carrier}
                  onChange={(e) => setForm((f) => ({ ...f, carrier: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none"
                  required
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {CARRIER_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, carrier: c }))}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Recipient Name
                  </label>
                  <input
                    value={form.recipient_name}
                    onChange={(e) => setForm((f) => ({ ...f, recipient_name: e.target.value }))}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Tracking / Ref #
                  </label>
                  <input
                    value={form.tracking_no}
                    onChange={(e) => setForm((f) => ({ ...f, tracking_no: e.target.value }))}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Notes
                </label>
                <input
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="e.g. Fragile box at shelf B"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none"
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
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {saving ? "Logging..." : "Log Parcel"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
