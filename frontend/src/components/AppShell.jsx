import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { supabase, getUserProfile } from "../supabaseClient";
import { formatRelativeTime } from "../utils/api";
import {
  BadgeCheckIcon,
  BanIcon,
  BellIcon,
  BuildingIcon,
  ClipboardListIcon,
  DashboardIcon,
  DoorOpenIcon,
  LogOutIcon,
  MegaphoneIcon,
  MenuIcon,
  PackageIcon,
  ShieldCheckIcon,
  SirenIcon,
  SparklesIcon,
  UserPlusIcon,
  UsersIcon,
  XIcon,
} from "./Icons";

export default function AppShell({ title, subtitle, actions, children }) {
  const [profile, setProfile] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [activeSos, setActiveSos] = useState(null);
  const [badges, setBadges] = useState({ pending: 0, parcels: 0, incidents: 0 });

  const location = useLocation();
  const navigate = useNavigate();
  const notifRef = useRef(null);

  const pushNotif = useCallback((notif) => {
    setNotifications((prev) => [
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ts: new Date().toISOString(), ...notif },
      ...prev.slice(0, 14),
    ]);
    setUnreadCount((c) => c + 1);
  }, []);

  const loadCounts = useCallback(async (prof) => {
    if (!prof) return;
    try {
      let vQuery = supabase
        .from("visitors")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending");

      let pQuery = supabase
        .from("parcels")
        .select("id", { count: "exact", head: true })
        .eq("status", "at_gate");

      let iQuery = supabase
        .from("incidents")
        .select("id, title, severity, status, location")
        .neq("status", "resolved")
        .order("created_at", { ascending: false })
        .limit(20);

      if (prof.role === "resident") {
        if (prof.household_id) {
          vQuery = vQuery.eq("host_household_id", prof.household_id);
          pQuery = pQuery.eq("household_id", prof.household_id);
          iQuery = iQuery.or(`reported_by.eq.${prof.id},household_id.eq.${prof.household_id}`);
        } else {
          setBadges({ pending: 0, parcels: 0, incidents: 0 });
          setActiveSos(null);
          return;
        }
      }

      const [vRes, pRes, iRes] = await Promise.all([vQuery, pQuery, iQuery]);
      const openIncidents = iRes.data || [];
      const criticalOpen = openIncidents.find(
        (inc) => inc.severity === "critical" && inc.status === "open"
      );

      setActiveSos(criticalOpen || null);
      setBadges({
        pending: vRes.count || 0,
        parcels: pRes.count || 0,
        incidents: openIncidents.length,
      });
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    let channel = null;

    (async () => {
      const p = await getUserProfile();
      if (!mounted) return;
      setProfile(p);
      await loadCounts(p);

      channel = supabase
        .channel("appshell-live")
        .on("postgres_changes", { event: "*", schema: "public", table: "visitors" }, (payload) => {
          loadCounts(p);
          const row = payload.new;
          if (!row) return;
          if (p?.role === "resident" && row.host_household_id !== p.household_id) return;

          if (payload.eventType === "INSERT") {
            pushNotif({
              title: row.is_walkin ? "Walk-in Visitor at Gate" : "New Visitor Pass",
              body: `${row.name} (${row.status})`,
              to: p?.role === "guard" ? "/guard-visitors" : "/resident-visitors",
            });
          } else if (payload.eventType === "UPDATE") {
            pushNotif({
              title: `Visitor ${String(row.status || "").replace(/_/g, " ")}`,
              body: `${row.name}`,
              to: p?.role === "guard" ? "/guard-visitors" : "/resident-visitors",
            });
          }
        })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "parcels" }, (payload) => {
          loadCounts(p);
          const row = payload.new;
          if (p?.role === "resident" && row?.household_id !== p.household_id) return;
          pushNotif({
            title: "Parcel Arrived at Gate",
            body: `${row.carrier}${row.recipient_name ? ` for ${row.recipient_name}` : ""}`,
            to: "/parcels",
          });
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "incidents" }, (payload) => {
          loadCounts(p);
          const row = payload.new;
          if (payload.eventType === "INSERT" && row) {
            pushNotif({
              title: row.severity === "critical" ? "SOS Emergency Alert" : "Security Incident",
              body: row.title,
              to: "/incidents",
            });
          }
        })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "broadcasts" }, (payload) => {
          const row = payload.new;
          if (row) {
            pushNotif({
              title: row.is_urgent ? `Urgent: ${row.title}` : row.title,
              body: row.message,
              to: "/broadcasts",
            });
          }
        })
        .subscribe();
    })();

    return () => {
      mounted = false;
      if (channel) supabase.removeChannel(channel);
    };
  }, [loadCounts, pushNotif]);

  useEffect(() => {
    setMobileOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onOutsideClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, []);

  const logout = async () => {
    try {
      await supabase.auth.signOut({ scope: "global" });
      localStorage.clear();
      sessionStorage.clear();
    } catch (error) {
      console.error("Logout failed:", error);
    } finally {
      window.location.href = "/";
    }
  };

  const navGroups = useMemo(() => {
    const role = profile?.role;
    const main = [{ to: "/dashboard", label: "Dashboard", icon: DashboardIcon }];

    if (role !== "guard") {
      main.push({ to: "/visitor", label: "Create Pass", icon: UserPlusIcon });
    }

    if (role === "resident" || role === "admin") {
      main.push({
        to: "/resident-visitors",
        label: "My Visitors",
        icon: UsersIcon,
        badge: role === "resident" ? badges.pending : 0,
      });
    }

    if (role === "guard" || role === "admin") {
      main.push({
        to: "/guard-visitors",
        label: "Gate Control",
        icon: DoorOpenIcon,
        badge: badges.pending,
      });
    }

    const community = [
      { to: "/trusted-passes", label: "Trusted Passes", icon: BadgeCheckIcon },
      { to: "/parcels", label: "Parcels Desk", icon: PackageIcon, badge: badges.parcels },
      { to: "/incidents", label: "SOS & Incidents", icon: SirenIcon, badge: badges.incidents },
      { to: "/watchlist", label: "Watchlist", icon: BanIcon },
      { to: "/chat", label: "AI Copilot", icon: SparklesIcon },
      { to: "/broadcasts", label: "Announcements", icon: MegaphoneIcon },
    ];

    const governance = [];
    if (role === "admin") {
      governance.push(
        { to: "/audit", label: "Audit Log", icon: ClipboardListIcon },
        { to: "/admin", label: "Community Admin", icon: BuildingIcon }
      );
    }

    return [
      { label: "Operations", items: main },
      { label: "Security & Services", items: community },
      ...(governance.length ? [{ label: "Administration", items: governance }] : []),
    ];
  }, [profile, badges]);

  const initial = (profile?.display_name?.trim()?.[0] || "U").toUpperCase();
  const roleBadge =
    profile?.role === "admin"
      ? "bg-violet-50 text-violet-700 border-violet-200"
      : profile?.role === "guard"
      ? "bg-sky-50 text-sky-700 border-sky-200"
      : "bg-emerald-50 text-emerald-700 border-emerald-200";

  const NotificationDropdown = () => (
    <div className="relative" ref={notifRef}>
      <button
        type="button"
        onClick={() => {
          setNotifOpen((v) => !v);
          setUnreadCount(0);
        }}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
        aria-label="Live notifications"
      >
        <BellIcon className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {notifOpen && (
        <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Live Activity Feed
            </span>
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={() => setNotifications([])}
                className="text-xs font-medium text-indigo-600 hover:underline"
              >
                Clear
              </button>
            )}
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-400">
                Listening for real-time visitor, parcel & security updates…
              </p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    if (n.to) navigate(n.to);
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-slate-50 transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{n.title}</span>
                    <span className="text-[10px] text-slate-400">{formatRelativeTime(n.ts)}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{n.body}</p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-white border-r border-slate-200/80">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-100 shrink-0">
        <Link to="/dashboard" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-slate-900 text-white shadow-sm">
            <ShieldCheckIcon className="w-5 h-5" />
          </div>
          <div>
            <span className="block text-sm font-bold tracking-tight text-slate-900">GateFlow</span>
            <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
              Visitor System
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <XIcon className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group) => (
          <div key={group.label}>
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = location.pathname === item.to;
                const IconComp = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`group flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-all ${
                      active
                        ? "bg-slate-900 text-white shadow-sm"
                        : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <IconComp
                        className={`w-4 h-4 shrink-0 ${
                          active ? "text-indigo-300" : "text-slate-400 group-hover:text-slate-700"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge > 0 && (
                      <span
                        className={`ml-2 inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                          active ? "bg-indigo-500 text-white" : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-100 p-3 space-y-2 shrink-0">
        <Link
          to="/profile"
          className={`flex items-center gap-3 rounded-xl p-2.5 transition ${
            location.pathname === "/profile" ? "bg-slate-100" : "hover:bg-slate-50"
          }`}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 text-sm font-bold">
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">
              {profile?.display_name || "Loading..."}
            </p>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span
                className={`inline-flex rounded-md border px-1.5 py-0.2 text-[10px] font-semibold capitalize ${roleBadge}`}
              >
                {profile?.role || "member"}
              </span>
              {profile?.household?.flat_no && (
                <span className="text-[11px] font-mono text-slate-500 truncate">
                  {profile.household.flat_no}
                </span>
              )}
            </div>
          </div>
        </Link>

        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 transition"
        >
          <LogOutIcon className="w-4 h-4" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50/70 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-72 max-w-[85vw] z-10 shadow-2xl">
            {renderSidebarContent()}
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between h-14 px-4 bg-white/90 backdrop-blur-md border-b border-slate-200/80 lg:hidden no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50"
              aria-label="Open navigation menu"
            >
              <MenuIcon className="w-5 h-5" />
            </button>
            <Link to="/dashboard" className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
                <ShieldCheckIcon className="w-4 h-4" />
              </div>
              <span className="text-sm font-bold text-slate-900">GateFlow</span>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <NotificationDropdown />
            <Link
              to="/profile"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold"
            >
              {initial}
            </Link>
          </div>
        </header>

        {/* Global Critical SOS Alert Bar */}
        {activeSos && (profile?.role === "guard" || profile?.role === "admin") && (
          <div className="bg-rose-600 text-white px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm no-print">
            <div className="flex items-center gap-2 font-semibold min-w-0">
              <SirenIcon className="w-4 h-4 shrink-0 animate-pulse" />
              <span className="truncate">
                ACTIVE SOS ALERT: {activeSos.title}
                {activeSos.location ? ` (${activeSos.location})` : ""}
              </span>
            </div>
            <Link
              to="/incidents"
              className="shrink-0 rounded-lg bg-white text-rose-700 px-3 py-1 text-xs font-bold hover:bg-rose-50"
            >
              Respond
            </Link>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {(title || actions) && (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-6 pb-5 border-b border-slate-200/70">
              <div>
                {title && (
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                    {title}
                  </h1>
                )}
                {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {actions}
                <div className="hidden lg:block no-print">
                  <NotificationDropdown />
                </div>
              </div>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
