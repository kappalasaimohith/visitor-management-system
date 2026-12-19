import { useCallback, useEffect, useMemo, useState } from "react";
import AppShell from "../components/AppShell";
import { apiFetch, formatDateTime, formatDurationSince } from "../utils/api";
import { supabase } from "../supabaseClient";
import { useToast } from "../components/ToastContext";
import { StatusBadge, VisitorTypeBadge } from "../components/StatusBadge";
import VisitorDetailModal from "../components/VisitorDetailModal";
import VisitorEditModal from "../components/VisitorEditModal";
import DenyModal from "../components/DenyModal";
import PassCardModal from "../components/PassCardModal";
import {
  AlertTriangleIcon,
  CarIcon,
  EditIcon,
  PlusIcon,
  QrCodeIcon,
  RefreshIcon,
  SearchIcon,
  XIcon,
} from "../components/Icons";

export default function GuardVisitorList() {
  const { toast } = useToast();
  const [visitors, setVisitors] = useState([]);
  const [households, setHouseholds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState("queue"); // queue | inside | history

  const [verifyCode, setVerifyCode] = useState("");
  const [verifyMatch, setVerifyMatch] = useState(null);
  const [verifying, setVerifying] = useState(false);

  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInForm, setWalkInForm] = useState({
    host_household_id: "",
    name: "",
    phone: "",
    visitor_type: "delivery",
    company: "",
    purpose: "",
    vehicle_no: "",
    notes: "",
  });
  const [submittingWalkIn, setSubmittingWalkIn] = useState(false);

  const [detailVisitor, setDetailVisitor] = useState(null);
  const [editVisitor, setEditVisitor] = useState(null);
  const [passVisitor, setPassVisitor] = useState(null);
  const [denyTarget, setDenyTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const fetchData = useCallback(async () => {
    try {
      const [visRes, hhRes] = await Promise.all([
        apiFetch("/api/visitors?limit=250"),
        apiFetch("/api/households").catch(() => ({ households: [] })),
      ]);
      setVisitors(visRes.visitors || []);
      const hhList = hhRes.households || [];
      setHouseholds(hhList);
      setWalkInForm((prev) => ({
        ...prev,
        host_household_id: prev.host_household_id || hhList[0]?.id || "",
      }));
    } catch (err) {
      toast.error(err.message || "Failed to load gate data");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData();
    const sub = supabase
      .channel("guard-gate-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "visitors" }, fetchData)
      .subscribe();
    return () => {
      supabase.removeChannel(sub);
    };
  }, [fetchData]);

  const counts = useMemo(
    () => ({
      queue: visitors.filter((v) => v.status === "pending" || v.status === "approved").length,
      inside: visitors.filter((v) => v.status === "checked_in").length,
      history: visitors.filter((v) =>
        ["checked_out", "denied", "cancelled", "expired"].includes(v.status)
      ).length,
    }),
    [visitors]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visitors.filter((v) => {
      if (activeTab === "queue" && !["pending", "approved"].includes(v.status)) return false;
      if (activeTab === "inside" && v.status !== "checked_in") return false;
      if (
        activeTab === "history" &&
        !["checked_out", "denied", "cancelled", "expired"].includes(v.status)
      ) {
        return false;
      }

      if (!q) return true;
      const hay = `${v.name} ${v.purpose || ""} ${v.pass_code || ""} ${v.vehicle_no || ""} ${
        v.host_household?.flat_no || ""
      } ${v.host_household?.name || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [visitors, activeTab, query]);

  const runAction = async (visitorId, action, extra = {}) => {
    setBusyId(visitorId);
    try {
      await apiFetch(`/api/visitors/${action}`, {
        method: "POST",
        body: JSON.stringify({ visitorId, ...extra }),
      });
      const labelMap = {
        approve: "Visitor approved",
        deny: "Visitor denied",
        checkin: "Visitor checked in",
        checkout: "Visitor checked out",
      };
      toast.success(labelMap[action] || "Updated");
      if (action === "deny") setDenyTarget(null);
      fetchData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyCode = async (e) => {
    e.preventDefault();
    const code = verifyCode.trim().toUpperCase();
    if (!code) return;
    setVerifying(true);
    setVerifyMatch(null);
    try {
      const res = await apiFetch(`/api/visitors/verify-code/${encodeURIComponent(code)}`);
      setVerifyMatch(res);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setVerifying(false);
    }
  };

  const handleVerifyCheckIn = async () => {
    if (!verifyMatch) return;
    try {
      if (verifyMatch.matchType === "visitor") {
        await apiFetch("/api/visitors/checkin", {
          method: "POST",
          body: JSON.stringify({ visitorId: verifyMatch.visitor.id }),
        });
        toast.success(`${verifyMatch.visitor.name} checked in!`);
      } else {
        await apiFetch(`/api/frequent-visitors/${verifyMatch.frequentVisitor.id}/checkin`, {
          method: "POST",
          body: JSON.stringify({ checkInNow: true }),
        });
        toast.success(`${verifyMatch.frequentVisitor.name} checked in via Trusted Pass!`);
      }
      setVerifyCode("");
      setVerifyMatch(null);
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleWalkInSubmit = async (e) => {
    e.preventDefault();
    if (!walkInForm.host_household_id || !walkInForm.name.trim()) {
      toast.error("Flat and visitor name are required.");
      return;
    }
    setSubmittingWalkIn(true);
    try {
      const res = await apiFetch("/api/visitors/create", {
        method: "POST",
        body: JSON.stringify({
          ...walkInForm,
          purpose:
            walkInForm.purpose.trim() ||
            `${walkInForm.visitor_type.charAt(0).toUpperCase() + walkInForm.visitor_type.slice(1)} at Gate`,
        }),
      });
      toast.success(`Walk-in logged (${res.visitor.pass_code}) — awaiting resident approval`);
      if (res.watchlistWarning) {
        toast.info(
          `Watchlist Alert: ${res.watchlistWarning.name} — ${res.watchlistWarning.reason}`,
          "Security Warning"
        );
      }
      setWalkInOpen(false);
      setWalkInForm((prev) => ({
        ...prev,
        name: "",
        phone: "",
        company: "",
        purpose: "",
        vehicle_no: "",
        notes: "",
      }));
      fetchData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmittingWalkIn(false);
    }
  };

  return (
    <AppShell
      title="Gate Control"
      subtitle="Verify digital passes, log walk-in arrivals, and manage entry/exit logs."
      actions={
        <>
          <button
            type="button"
            onClick={fetchData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshIcon className="w-4 h-4" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setWalkInOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm"
          >
            <PlusIcon className="w-4 h-4" />
            Log Walk-in
          </button>
        </>
      }
    >
      {/* Pass Code Quick Verifier */}
      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <form onSubmit={handleVerifyCode} className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900 shrink-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <QrCodeIcon className="w-5 h-5" />
            </div>
            <span>Verify Gate Pass Code</span>
          </div>
          <div className="flex flex-1 gap-2">
            <input
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value.toUpperCase())}
              placeholder="Enter 6-character code (e.g. A7K9M2)"
              maxLength={8}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-mono uppercase tracking-wider outline-none focus:bg-white focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
            />
            <button
              type="submit"
              disabled={verifying || !verifyCode.trim()}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {verifying ? "Checking..." : "Lookup"}
            </button>
          </div>
        </form>

        {verifyMatch && (
          <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2.5">
            {verifyMatch.watchlistMatch && (
              <div className="flex items-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white">
                <AlertTriangleIcon className="w-4 h-4 shrink-0" />
                <span>
                  WATCHLIST {verifyMatch.watchlistMatch.severity === "block" ? "BLOCK" : "WARNING"}:{" "}
                  {verifyMatch.watchlistMatch.reason}
                </span>
              </div>
            )}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {verifyMatch.matchType === "visitor" ? (
              <>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{verifyMatch.visitor.name}</span>
                    <StatusBadge status={verifyMatch.visitor.status} />
                    <span className="font-mono text-xs font-bold text-slate-700">
                      {verifyMatch.visitor.host_household?.flat_no || "No Flat"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {verifyMatch.visitor.purpose || "Visit"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {verifyMatch.visitor.status === "approved" && (
                    <button
                      type="button"
                      onClick={handleVerifyCheckIn}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Check In Visitor
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setVerifyMatch(null)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-white"
                  >
                    <XIcon className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">
                      {verifyMatch.frequentVisitor.name}
                    </span>
                    <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-xs font-semibold">
                      Trusted Pass
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-700">
                      {verifyMatch.frequentVisitor.household?.flat_no || "—"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {verifyMatch.frequentVisitor.purpose}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleVerifyCheckIn}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Direct Check In
                </button>
              </>
            )}
            </div>
          </div>
        )}
      </div>

      {/* Tabs + Search */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "queue", label: "Entry Queue", count: counts.queue },
            { id: "inside", label: "Currently Inside", count: counts.inside },
            { id: "history", label: "Completed & Denied", count: counts.history },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                activeTab === tab.id
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {tab.label}
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                  activeTab === tab.id ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search flat, visitor, vehicle, code..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-4 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
          />
        </div>
      </div>

      {/* Cards Grid */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-44 rounded-2xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
          <p className="text-base font-semibold text-slate-800">No visitors in this view</p>
          <p className="text-sm text-slate-500 mt-1">
            Use &ldquo;Log Walk-in&rdquo; to register an unscheduled arrival at the gate.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((v) => (
            <div
              key={v.id}
              onClick={() => setDetailVisitor(v)}
              className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between shadow-xs hover:border-indigo-300 hover:shadow-md transition"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-bold text-base text-slate-900 truncate">{v.name}</h3>
                    <p className="text-sm text-slate-500 truncate mt-0.5">
                      {v.purpose || "Visit"}
                      {v.company ? ` • ${v.company}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="inline-flex items-center rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold text-white">
                      {v.host_household?.flat_no || "N/A"}
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <StatusBadge status={v.status} />
                  <VisitorTypeBadge type={v.visitor_type} />
                  {v.status === "checked_in" &&
                    v.scheduled_to &&
                    new Date(v.scheduled_to).getTime() < Date.now() && (
                      <span className="inline-flex items-center gap-1 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        <AlertTriangleIcon className="w-3 h-3" />
                        Overstay
                      </span>
                    )}
                  {v.is_walkin && (
                    <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      Walk-in
                    </span>
                  )}
                  {v.pass_code && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPassVisitor(v);
                      }}
                      className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      {v.pass_code}
                    </button>
                  )}
                </div>

                <div className="mt-3 space-y-1 text-xs text-slate-500">
                  {v.vehicle_no && (
                    <p className="flex items-center gap-1.5 font-mono text-slate-700">
                      <CarIcon className="w-3.5 h-3.5 text-slate-400" />
                      {v.vehicle_no}
                    </p>
                  )}
                  <p>
                    {v.status === "checked_in" && v.checked_in_at
                      ? formatDurationSince(v.checked_in_at)
                      : formatDateTime(v.created_at)}
                  </p>
                </div>
              </div>

              {/* Action Footer */}
              <div
                className="mt-4 pt-3.5 border-t border-slate-100 grid grid-cols-2 gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                {v.status === "pending" && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === v.id}
                      onClick={() => runAction(v.id, "approve")}
                      className="rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === v.id}
                      onClick={() => setDenyTarget(v)}
                      className="rounded-xl bg-rose-600 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition"
                    >
                      Deny
                    </button>
                  </>
                )}
                {v.status === "approved" && (
                  <button
                    type="button"
                    disabled={busyId === v.id}
                    onClick={() => runAction(v.id, "checkin")}
                    className="col-span-2 rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
                  >
                    Check In Visitor
                  </button>
                )}
                {v.status === "checked_in" && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === v.id}
                      onClick={() => runAction(v.id, "checkout")}
                      className="rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
                    >
                      Check Out
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditVisitor(v)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                    >
                      <EditIcon className="w-3.5 h-3.5" />
                      Gate Note
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Walk-In Registration Modal */}
      {walkInOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs"
            onClick={() => setWalkInOpen(false)}
          />
          <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Log Walk-In Visitor</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Notifies the resident household immediately for gate approval.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWalkInOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
              >
                <XIcon className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleWalkInSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Destination Flat *
                  </label>
                  <select
                    value={walkInForm.host_household_id}
                    onChange={(e) =>
                      setWalkInForm((f) => ({ ...f, host_household_id: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
                    required
                  >
                    {households.length === 0 && <option value="">No households found</option>}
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
                    Visitor Type
                  </label>
                  <select
                    value={walkInForm.visitor_type}
                    onChange={(e) => setWalkInForm((f) => ({ ...f, visitor_type: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
                  >
                    <option value="delivery">Delivery</option>
                    <option value="cab">Cab / Taxi</option>
                    <option value="guest">Guest</option>
                    <option value="service">Service / Repair</option>
                    <option value="contractor">Contractor</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Visitor Name *
                  </label>
                  <input
                    value={walkInForm.name}
                    onChange={(e) => setWalkInForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Visitor full name"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Phone
                  </label>
                  <input
                    value={walkInForm.phone}
                    onChange={(e) => setWalkInForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Company / Agency
                  </label>
                  <input
                    value={walkInForm.company}
                    onChange={(e) => setWalkInForm((f) => ({ ...f, company: e.target.value }))}
                    placeholder="e.g. Swiggy, Uber"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Vehicle No
                  </label>
                  <input
                    value={walkInForm.vehicle_no}
                    onChange={(e) =>
                      setWalkInForm((f) => ({ ...f, vehicle_no: e.target.value.toUpperCase() }))
                    }
                    placeholder="KA-01-XY-0001"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono uppercase outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Purpose / Gate Note
                </label>
                <input
                  value={walkInForm.purpose}
                  onChange={(e) => setWalkInForm((f) => ({ ...f, purpose: e.target.value }))}
                  placeholder="e.g. Package delivery at main gate"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setWalkInOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingWalkIn}
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {submittingWalkIn ? "Logging..." : "Notify Host & Log"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
        role="guard"
        onClose={() => setEditVisitor(null)}
        onSaved={fetchData}
      />
      <PassCardModal visitor={passVisitor} onClose={() => setPassVisitor(null)} />
      <DenyModal
        visitor={denyTarget}
        onClose={() => setDenyTarget(null)}
        onConfirm={(id, reason) => runAction(id, "deny", { reason })}
        loading={Boolean(busyId)}
      />
    </AppShell>
  );
}
