import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AppShell from "../components/AppShell";
import { apiFetch, formatDateTime, formatRelativeTime } from "../utils/api";
import { supabase } from "../supabaseClient";
import { useToast } from "../components/ToastContext";
import { StatusBadge, VisitorTypeBadge } from "../components/StatusBadge";
import PassCardModal from "../components/PassCardModal";
import VisitorDetailModal from "../components/VisitorDetailModal";
import DenyModal from "../components/DenyModal";
import {
  AlertTriangleIcon,
  BadgeCheckIcon,
  DoorOpenIcon,
  MegaphoneIcon,
  PackageIcon,
  PlusIcon,
  QrCodeIcon,
  SearchIcon,
  SirenIcon,
  SparklesIcon,
  UserPlusIcon,
} from "../components/Icons";

export default function Dashboard() {
  const { toast } = useToast();
  const [profile, setProfile] = useState(null);
  const [visitors, setVisitors] = useState([]);
  const [parcels, setParcels] = useState([]);
  const [broadcasts, setBroadcasts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [passVisitor, setPassVisitor] = useState(null);
  const [detailVisitor, setDetailVisitor] = useState(null);
  const [denyTarget, setDenyTarget] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Guard quick pass verification right on dashboard
  const [verifyCode, setVerifyCode] = useState("");
  const [verifyResult, setVerifyResult] = useState(null);
  const [verifying, setVerifying] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [profRes, visRes, parRes, bcRes] = await Promise.all([
        apiFetch("/api/users/profile"),
        apiFetch("/api/visitors?limit=100").catch(() => ({ visitors: [] })),
        apiFetch("/api/parcels").catch(() => ({ parcels: [] })),
        apiFetch("/api/broadcasts?limit=5").catch(() => ({ broadcasts: [] })),
      ]);
      setProfile(profRes.user);
      setVisitors(visRes.visitors || []);
      setParcels(parRes.parcels || []);
      setBroadcasts(bcRes.broadcasts || []);
    } catch (err) {
      toast.error(err.message || "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
    const channel = supabase
      .channel("dashboard-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "visitors" }, loadData)
      .on("postgres_changes", { event: "*", schema: "public", table: "parcels" }, loadData)
      .on("postgres_changes", { event: "*", schema: "public", table: "broadcasts" }, loadData)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const role = profile?.role || "resident";

  const stats = useMemo(() => {
    const pending = visitors.filter((v) => v.status === "pending").length;
    const approved = visitors.filter((v) => v.status === "approved").length;
    const inside = visitors.filter((v) => v.status === "checked_in").length;
    const waitingParcels = parcels.filter((p) => p.status === "at_gate").length;
    return { pending, approved, inside, waitingParcels, total: visitors.length };
  }, [visitors, parcels]);

  const urgentBroadcast = useMemo(() => {
    const now = Date.now();
    return broadcasts.find(
      (b) => b.is_urgent && (!b.expires_at || new Date(b.expires_at).getTime() > now)
    );
  }, [broadcasts]);

  const pendingList = useMemo(
    () => visitors.filter((v) => v.status === "pending").slice(0, 4),
    [visitors]
  );

  const waitingParcels = useMemo(
    () => parcels.filter((p) => p.status === "at_gate").slice(0, 4),
    [parcels]
  );

  const handleApprove = async (visitorId) => {
    setActionLoading(true);
    try {
      await apiFetch("/api/visitors/approve", {
        method: "POST",
        body: JSON.stringify({ visitorId }),
      });
      toast.success("Visitor approved");
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDenyConfirm = async (visitorId, reason) => {
    setActionLoading(true);
    try {
      await apiFetch("/api/visitors/deny", {
        method: "POST",
        body: JSON.stringify({ visitorId, reason }),
      });
      toast.info("Visitor entry denied");
      setDenyTarget(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleCollectParcel = async (parcelId) => {
    try {
      await apiFetch(`/api/parcels/${parcelId}/collect`, { method: "POST" });
      toast.success("Parcel marked as collected");
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleQuickVerify = async (e) => {
    e.preventDefault();
    const code = verifyCode.trim().toUpperCase();
    if (!code) return;
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await apiFetch(`/api/visitors/verify-code/${encodeURIComponent(code)}`);
      setVerifyResult(res);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setVerifying(false);
    }
  };

  const handleQuickCheckIn = async () => {
    if (!verifyResult) return;
    try {
      if (verifyResult.matchType === "visitor") {
        await apiFetch("/api/visitors/checkin", {
          method: "POST",
          body: JSON.stringify({ visitorId: verifyResult.visitor.id }),
        });
        toast.success(`${verifyResult.visitor.name} checked in`);
      } else if (verifyResult.matchType === "frequent_visitor") {
        await apiFetch(`/api/frequent-visitors/${verifyResult.frequentVisitor.id}/checkin`, {
          method: "POST",
          body: JSON.stringify({ checkInNow: true }),
        });
        toast.success(`${verifyResult.frequentVisitor.name} checked in via Trusted Pass`);
      }
      setVerifyCode("");
      setVerifyResult(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const greetingName = profile?.display_name?.split(" ")[0] || "there";
  const subtitle =
    role === "guard"
      ? "Live gate operations, pass verification, and walk-in monitoring."
      : role === "admin"
      ? "Community-wide visitor traffic, security alerts, and operations."
      : profile?.household?.flat_no
      ? `Unit ${profile.household.flat_no}${profile.household.block ? ` • ${profile.household.block}` : ""} — Real-time visitor & parcel activity.`
      : "Real-time overview of your household visitors and passes.";

  const actions = (
    <>
      <Link
        to="/chat"
        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 shadow-xs transition"
      >
        <SparklesIcon className="w-4 h-4 text-indigo-600" />
        AI Copilot
      </Link>
      {role !== "guard" ? (
        <Link
          to="/visitor"
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm transition"
        >
          <PlusIcon className="w-4 h-4" />
          New Visitor Pass
        </Link>
      ) : (
        <Link
          to="/guard-visitors"
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm transition"
        >
          <DoorOpenIcon className="w-4 h-4" />
          Open Gate Console
        </Link>
      )}
    </>
  );

  return (
    <AppShell title={`Welcome back, ${greetingName}`} subtitle={subtitle} actions={actions}>
      {/* Urgent Broadcast Banner */}
      {urgentBroadcast && (
        <div className="mb-6 rounded-2xl border border-rose-200 bg-gradient-to-r from-rose-50 to-orange-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
              <AlertTriangleIcon className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                  Urgent Alert
                </span>
                <span className="text-xs text-rose-500">
                  {formatRelativeTime(urgentBroadcast.created_at)}
                </span>
              </div>
              <h3 className="text-sm font-bold text-slate-900">{urgentBroadcast.title}</h3>
              <p className="text-sm text-slate-700 mt-0.5 line-clamp-2">{urgentBroadcast.message}</p>
            </div>
          </div>
          <Link
            to="/broadcasts"
            className="shrink-0 rounded-xl bg-white border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition self-start sm:self-center"
          >
            View Notices
          </Link>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Pending Approval
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-amber-600">{stats.pending}</p>
          <p className="mt-1 text-xs text-slate-500">Awaiting host decision</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Approved Passes
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-emerald-600">{stats.approved}</p>
          <p className="mt-1 text-xs text-slate-500">Ready for gate check-in</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Currently Inside
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-sky-600">{stats.inside}</p>
          <p className="mt-1 text-xs text-slate-500">Active on premises</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Parcels at Gate
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-indigo-600">
            {stats.waitingParcels}
          </p>
          <p className="mt-1 text-xs text-slate-500">Waiting for pickup</p>
        </div>
      </div>

      {/* Guard Quick Code Verify Bar */}
      {(role === "guard" || role === "admin") && (
        <div className="mb-8 rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-slate-900 to-indigo-950 p-5 text-white shadow-md">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-indigo-300 text-xs font-semibold uppercase tracking-wider">
                <QrCodeIcon className="w-4 h-4" />
                Quick Gate Pass Verification
              </div>
              <p className="text-sm text-slate-300 mt-1">
                Enter a visitor or trusted 6-character pass code to verify and check in immediately.
              </p>
            </div>
            <form onSubmit={handleQuickVerify} className="flex gap-2 w-full md:w-auto">
              <div className="relative flex-1 md:w-56">
                <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value.toUpperCase())}
                  placeholder="e.g. A7K9M2"
                  maxLength={8}
                  className="w-full rounded-xl bg-white/10 border border-white/20 pl-9 pr-3 py-2.5 text-sm font-mono uppercase tracking-wider text-white placeholder:text-slate-400 outline-none focus:border-indigo-400 focus:bg-white/15"
                />
              </div>
              <button
                type="submit"
                disabled={verifying || !verifyCode.trim()}
                className="rounded-xl bg-indigo-500 hover:bg-indigo-400 px-4 py-2.5 text-sm font-semibold text-white transition disabled:opacity-50"
              >
                {verifying ? "Checking..." : "Verify"}
              </button>
            </form>
          </div>

          {verifyResult && (
            <div className="mt-4 rounded-xl bg-white/10 border border-white/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {verifyResult.matchType === "visitor" ? (
                <>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white">{verifyResult.visitor.name}</span>
                      <StatusBadge status={verifyResult.visitor.status} />
                    </div>
                    <p className="text-xs text-slate-300 mt-1">
                      Flat {verifyResult.visitor.host_household?.flat_no || "—"} •{" "}
                      {verifyResult.visitor.purpose || "Visit"}
                    </p>
                  </div>
                  {verifyResult.visitor.status === "approved" && (
                    <button
                      type="button"
                      onClick={handleQuickCheckIn}
                      className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 transition"
                    >
                      Check In Now
                    </button>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white">
                        {verifyResult.frequentVisitor.name}
                      </span>
                      <span className="rounded-full bg-emerald-500/20 text-emerald-200 px-2 py-0.5 text-[11px] font-semibold">
                        Trusted Pass
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1">
                      Flat {verifyResult.frequentVisitor.household?.flat_no || "—"} •{" "}
                      {verifyResult.frequentVisitor.purpose}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleQuickCheckIn}
                    className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 transition"
                  >
                    Direct Check In
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Pending Actions + Recent Visitors */}
        <div className="lg:col-span-2 space-y-6">
          {pendingList.length > 0 && (
            <section className="rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500 animate-pulse" />
                  <h2 className="text-base font-bold text-slate-900">Needs Your Approval</h2>
                </div>
                <Link
                  to={role === "guard" ? "/guard-visitors" : "/resident-visitors"}
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  View all
                </Link>
              </div>
              <div className="space-y-3">
                {pendingList.map((v) => (
                  <div
                    key={v.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900">{v.name}</span>
                        <VisitorTypeBadge type={v.visitor_type} />
                        {v.host_household?.flat_no && (
                          <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                            {v.host_household.flat_no}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {v.purpose || "Visit"} • {formatRelativeTime(v.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleApprove(v.id)}
                        className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => setDenyTarget(v)}
                        className="rounded-lg border border-rose-200 bg-white hover:bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition"
                      >
                        Deny
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">Recent Visitors</h2>
              <Link
                to={role === "guard" ? "/guard-visitors" : "/resident-visitors"}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                Manage all
              </Link>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-28 rounded-xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : visitors.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center">
                <UserPlusIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-700">No visitors recorded yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  {role === "guard"
                    ? "Walk-ins and pre-approved passes will appear here."
                    : "Create your first digital visitor pass to get started."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {visitors.slice(0, 6).map((v) => (
                  <div
                    key={v.id}
                    onClick={() => setDetailVisitor(v)}
                    className="cursor-pointer rounded-xl border border-slate-200/80 bg-white p-4 hover:border-indigo-300 hover:shadow-sm transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm text-slate-900 truncate">{v.name}</h3>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {v.purpose || "Visit"}
                        </p>
                      </div>
                      <StatusBadge status={v.status} />
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-400">{formatDateTime(v.created_at)}</span>
                      {v.pass_code && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPassVisitor(v);
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 font-mono font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          <QrCodeIcon className="w-3 h-3" />
                          {v.pass_code}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Parcels, Quick Links & Announcements */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <PackageIcon className="w-4 h-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900">Parcels at Gate</h2>
              </div>
              <Link to="/parcels" className="text-xs font-semibold text-indigo-600 hover:underline">
                View all
              </Link>
            </div>
            {waitingParcels.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No uncollected parcels at the gate.</p>
            ) : (
              <div className="space-y-2.5">
                {waitingParcels.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 border border-slate-100"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {p.carrier} {p.household?.flat_no ? `• ${p.household.flat_no}` : ""}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {p.recipient_name || "Resident"} • {formatRelativeTime(p.created_at)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCollectParcel(p.id)}
                      className="shrink-0 rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition"
                    >
                      Collected
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <MegaphoneIcon className="w-4 h-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900">Community Notices</h2>
              </div>
              <Link to="/broadcasts" className="text-xs font-semibold text-indigo-600 hover:underline">
                All notices
              </Link>
            </div>
            {broadcasts.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No recent community broadcasts.</p>
            ) : (
              <div className="space-y-3">
                {broadcasts.slice(0, 3).map((b) => (
                  <div key={b.id} className="border-b border-slate-100 last:border-0 pb-3 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 truncate">{b.title}</p>
                      {b.is_urgent && (
                        <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                          Urgent
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{b.message}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <Link
            to="/trusted-passes"
            className="flex items-center justify-between rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 hover:bg-indigo-50 transition"
          >
            <div className="flex items-center gap-3">
              <BadgeCheckIcon className="w-5 h-5 text-indigo-600" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Trusted Passes</p>
                <p className="text-xs text-slate-500">Daily help, drivers & regular guests</p>
              </div>
            </div>
            <span className="text-xs font-bold text-indigo-600">Manage →</span>
          </Link>

          <Link
            to="/incidents"
            className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50/60 p-4 hover:bg-rose-50 transition"
          >
            <div className="flex items-center gap-3">
              <SirenIcon className="w-5 h-5 text-rose-600" />
              <div>
                <p className="text-sm font-semibold text-slate-900">SOS & Security Desk</p>
                <p className="text-xs text-slate-500">Emergency dispatch & incident reports</p>
              </div>
            </div>
            <span className="text-xs font-bold text-rose-600">Open →</span>
          </Link>
        </div>
      </div>

      <PassCardModal visitor={passVisitor} onClose={() => setPassVisitor(null)} />
      <VisitorDetailModal
        visitor={detailVisitor}
        onClose={() => setDetailVisitor(null)}
        onShowPass={(v) => {
          setDetailVisitor(null);
          setPassVisitor(v);
        }}
      />
      <DenyModal
        visitor={denyTarget}
        onClose={() => setDenyTarget(null)}
        onConfirm={handleDenyConfirm}
        loading={actionLoading}
      />
    </AppShell>
  );
}
