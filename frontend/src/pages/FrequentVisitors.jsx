import { useCallback, useEffect, useState } from "react";
import AppShell from "../components/AppShell";
import { apiFetch } from "../utils/api";
import { getUserProfile, supabase } from "../supabaseClient";
import { useToast } from "../components/ToastContext";
import { VisitorTypeBadge } from "../components/StatusBadge";
import PassCardModal from "../components/PassCardModal";
import { BadgeCheckIcon, PlusIcon, QrCodeIcon, TrashIcon, XIcon } from "../components/Icons";

export default function FrequentVisitors() {
  const { toast, confirm } = useToast();
  const [profile, setProfile] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [issuedPass, setIssuedPass] = useState(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: "",
    phone: "",
    visitor_type: "service",
    purpose: "",
    company: "",
    vehicle_no: "",
    auto_approve: true,
    notes: "",
  });

  const load = useCallback(async () => {
    try {
      const [p, res] = await Promise.all([
        getUserProfile(),
        apiFetch("/api/frequent-visitors"),
      ]);
      setProfile(p);
      setItems(res.frequentVisitors || []);
    } catch (err) {
      toast.error(err.message || "Failed to load trusted passes");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
    const sub = supabase
      .channel("frequent-visitors-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "frequent_visitors" }, load)
      .subscribe();
    return () => supabase.removeChannel(sub);
  }, [load]);

  const role = profile?.role || "resident";
  const canCreate = role === "resident" || role === "admin";

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.purpose.trim()) {
      toast.error("Name and purpose are required.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/api/frequent-visitors", {
        method: "POST",
        body: JSON.stringify(form),
      });
      toast.success("Trusted pass added");
      setModalOpen(false);
      setForm({
        name: "",
        phone: "",
        visitor_type: "service",
        purpose: "",
        company: "",
        vehicle_no: "",
        auto_approve: true,
        notes: "",
      });
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (item) => {
    try {
      await apiFetch(`/api/frequent-visitors/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !item.is_active }),
      });
      toast.info(item.is_active ? "Trusted pass paused" : "Trusted pass activated");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleIssueVisit = async (item, checkInNow = false) => {
    try {
      const res = await apiFetch(`/api/frequent-visitors/${item.id}/checkin`, {
        method: "POST",
        body: JSON.stringify({ checkInNow }),
      });
      toast.success(
        checkInNow
          ? `${item.name} checked in at gate`
          : `Gate pass issued for ${item.name} (${res.visitor.pass_code})`
      );
      if (!checkInNow) setIssuedPass(res.visitor);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (item) => {
    const ok = await confirm({
      title: "Remove Trusted Pass?",
      message: `Remove ${item.name} from trusted frequent visitors? Their permanent pass code ${item.pass_code} will stop working.`,
      confirmText: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/frequent-visitors/${item.id}`, { method: "DELETE" });
      toast.success("Trusted pass removed");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell
      title="Trusted Passes"
      subtitle="Pre-registered daily help, family members, drivers, and regular service visitors."
      actions={
        canCreate && profile?.household_id && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm"
          >
            <PlusIcon className="w-4 h-4" />
            Add Trusted Pass
          </button>
        )
      }
    >
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-44 rounded-2xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
          <BadgeCheckIcon className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-base font-semibold text-slate-800">No trusted passes configured</p>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Add regular visitors like housekeepers, drivers, tutors, or close family for instant 1-tap gate passes.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div
              key={item.id}
              className={`rounded-2xl border bg-white p-5 shadow-xs flex flex-col justify-between transition ${
                item.is_active ? "border-slate-200" : "border-slate-200/70 opacity-65"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-base text-slate-900">{item.name}</h3>
                    <p className="text-sm text-slate-500">{item.purpose}</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      item.is_active
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {item.is_active ? "Active" : "Paused"}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <VisitorTypeBadge type={item.visitor_type} />
                  <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700">
                    <QrCodeIcon className="w-3.5 h-3.5" />
                    {item.pass_code}
                  </span>
                  {item.household?.flat_no && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                      {item.household.flat_no}
                    </span>
                  )}
                </div>

                {(item.phone || item.vehicle_no) && (
                  <p className="mt-3 text-xs text-slate-500">
                    {item.phone} {item.vehicle_no ? `• ${item.vehicle_no}` : ""}
                  </p>
                )}
              </div>

              <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center gap-2">
                {role === "guard" || role === "admin" ? (
                  <button
                    type="button"
                    disabled={!item.is_active}
                    onClick={() => handleIssueVisit(item, true)}
                    className="flex-1 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                  >
                    Check In Now
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!item.is_active}
                    onClick={() => handleIssueVisit(item, false)}
                    className="flex-1 rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                  >
                    Issue Today&apos;s Pass
                  </button>
                )}

                {(role === "admin" || item.household_id === profile?.household_id) && (
                  <>
                    <button
                      type="button"
                      onClick={() => toggleActive(item)}
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {item.is_active ? "Pause" : "Resume"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Delete"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  </>
                )}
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
              <h3 className="text-lg font-bold text-slate-900">New Trusted Pass</h3>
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
                  Full Name *
                </label>
                <input
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Lakshmi Devi"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-400"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Type
                  </label>
                  <select
                    value={form.visitor_type}
                    onChange={(e) => setForm((f) => ({ ...f, visitor_type: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="service">Service / Staff</option>
                    <option value="guest">Family / Guest</option>
                    <option value="cab">Regular Driver</option>
                    <option value="contractor">Contractor</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Phone
                  </label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+91..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Role / Purpose *
                </label>
                <input
                  value={form.purpose}
                  onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value }))}
                  placeholder="e.g. Daily Housekeeping, School Van"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Vehicle No (Optional)
                </label>
                <input
                  value={form.vehicle_no}
                  onChange={(e) => setForm((f) => ({ ...f, vehicle_no: e.target.value.toUpperCase() }))}
                  placeholder="KA-01-XX-0000"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono uppercase outline-none"
                />
              </div>
              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.auto_approve}
                  onChange={(e) => setForm((f) => ({ ...f, auto_approve: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                Allow direct check-in at gate with code
              </label>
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
                  {saving ? "Saving..." : "Save Pass"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PassCardModal visitor={issuedPass} onClose={() => setIssuedPass(null)} />
    </AppShell>
  );
}
