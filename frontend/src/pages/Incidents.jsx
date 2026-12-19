import { useCallback, useEffect, useState } from "react";
import AppShell from "../components/AppShell";
import { apiFetch, formatDateTime } from "../utils/api";
import { getUserProfile, supabase } from "../supabaseClient";
import { useToast } from "../components/ToastContext";
import { SirenIcon, XIcon } from "../components/Icons";

const SEVERITY_BADGES = {
  critical: "bg-rose-600 text-white",
  high: "bg-orange-100 text-orange-800 ring-1 ring-orange-200",
  medium: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  low: "bg-slate-100 text-slate-700",
};

const STATUS_BADGES = {
  open: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
  acknowledged: "bg-sky-50 text-sky-700 ring-1 ring-sky-200",
  resolved: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
};

export default function Incidents() {
  const { toast, confirm } = useToast();
  const [profile, setProfile] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [resolveTarget, setResolveTarget] = useState(null);
  const [resolutionNotes, setResolutionNotes] = useState("");

  const [form, setForm] = useState({
    title: "",
    category: "security",
    severity: "medium",
    location: "",
    description: "",
  });

  const load = useCallback(async () => {
    try {
      const [p, res] = await Promise.all([getUserProfile(), apiFetch("/api/incidents")]);
      setProfile(p);
      setIncidents(res.incidents || []);
    } catch (err) {
      toast.error(err.message || "Failed to load incidents");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
    const sub = supabase
      .channel("incidents-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "incidents" }, load)
      .subscribe();
    return () => supabase.removeChannel(sub);
  }, [load]);

  const isStaff = profile?.role === "guard" || profile?.role === "admin";

  const triggerSos = async (category, label) => {
    const ok = await confirm({
      title: `Trigger ${label}?`,
      message:
        "This immediately broadcasts a CRITICAL emergency alert to all security guards and administrators.",
      confirmText: "Send Emergency SOS",
      danger: true,
    });
    if (!ok) return;

    try {
      await apiFetch("/api/incidents", {
        method: "POST",
        body: JSON.stringify({
          title: label,
          category,
          severity: "critical",
          location: profile?.household?.flat_no
            ? `Unit ${profile.household.flat_no}`
            : "Main Community Premises",
          description: `Urgent SOS triggered by ${profile?.display_name || "resident"}`,
        }),
      });
      toast.error(`${label} sent to Gate Security!`, "SOS Dispatched");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch("/api/incidents", {
        method: "POST",
        body: JSON.stringify(form),
      });
      toast.success("Incident report submitted to security desk");
      setForm({ title: "", category: "security", severity: "medium", location: "", description: "" });
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcknowledge = async (id) => {
    try {
      await apiFetch(`/api/incidents/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "acknowledge" }),
      });
      toast.info("Incident acknowledged");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleResolveSubmit = async (e) => {
    e.preventDefault();
    if (!resolveTarget) return;
    try {
      await apiFetch(`/api/incidents/${resolveTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "resolve", resolution_notes: resolutionNotes }),
      });
      toast.success("Incident marked as resolved");
      setResolveTarget(null);
      setResolutionNotes("");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell
      title="SOS & Security Desk"
      subtitle="Trigger instant emergency alerts, report security/maintenance issues, and track response."
    >
      {/* 1-Tap SOS Emergency Panel */}
      <div className="mb-8 rounded-2xl border border-rose-200 bg-gradient-to-r from-rose-600 to-rose-700 p-5 text-white shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
              <SirenIcon className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold">Emergency SOS Dispatch</h2>
              <p className="text-xs text-rose-100 mt-0.5">
                Instantly alerts all on-duty guards and administrators with your unit & location.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => triggerSos("security", "Security Panic SOS")}
              className="rounded-xl bg-white text-rose-700 px-4 py-2 text-xs font-bold hover:bg-rose-50 transition shadow-sm"
            >
              Security Panic
            </button>
            <button
              type="button"
              onClick={() => triggerSos("medical", "Medical Emergency SOS")}
              className="rounded-xl bg-white/15 border border-white/30 text-white px-4 py-2 text-xs font-bold hover:bg-white/25 transition"
            >
              Medical Help
            </button>
            <button
              type="button"
              onClick={() => triggerSos("fire", "Fire / Smoke SOS")}
              className="rounded-xl bg-white/15 border border-white/30 text-white px-4 py-2 text-xs font-bold hover:bg-white/25 transition"
            >
              Fire Alert
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Report Incident Form */}
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4 self-start"
        >
          <h3 className="text-base font-bold text-slate-900">Report Incident</h3>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Title *
            </label>
            <input
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Unauthorized parking at Gate 2"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-400"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Category
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
              >
                <option value="security">Security</option>
                <option value="maintenance">Maintenance</option>
                <option value="noise">Noise / Nuisance</option>
                <option value="medical">Medical</option>
                <option value="fire">Fire Safety</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Severity
              </label>
              <select
                value={form.severity}
                onChange={(e) => setForm((f) => ({ ...f, severity: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Location
            </label>
            <input
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              placeholder="e.g. Basement Parking B1, Tower A"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Details
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Provide details for the security team..."
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? "Submitting..." : "Submit Report"}
          </button>
        </form>

        {/* Incidents Feed */}
        <div className="lg:col-span-2 space-y-4">
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-32 rounded-2xl border border-slate-200 bg-white animate-pulse" />
              ))}
            </div>
          ) : incidents.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
              <p className="text-base font-semibold text-slate-800">No active incidents</p>
              <p className="text-sm text-slate-500 mt-1">All clear across the community.</p>
            </div>
          ) : (
            incidents.map((inc) => (
              <div
                key={inc.id}
                className={`rounded-2xl border bg-white p-5 shadow-xs ${
                  inc.severity === "critical" && inc.status !== "resolved"
                    ? "border-rose-300 ring-2 ring-rose-100"
                    : "border-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                          SEVERITY_BADGES[inc.severity] || SEVERITY_BADGES.medium
                        }`}
                      >
                        {inc.severity}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          STATUS_BADGES[inc.status] || STATUS_BADGES.open
                        }`}
                      >
                        {inc.status}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium capitalize text-slate-600">
                        {inc.category}
                      </span>
                    </div>
                    <h4 className="mt-2 text-base font-bold text-slate-900">{inc.title}</h4>
                  </div>

                  <span className="text-xs text-slate-400">{formatDateTime(inc.created_at)}</span>
                </div>

                {inc.description && (
                  <p className="mt-2 text-sm text-slate-600">{inc.description}</p>
                )}

                <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
                  <span>Reported by: <strong className="text-slate-700">{inc.reporter_name}</strong></span>
                  {inc.location && <span>Location: <strong className="text-slate-700">{inc.location}</strong></span>}
                  {inc.household?.flat_no && (
                    <span className="font-mono font-semibold text-slate-700">{inc.household.flat_no}</span>
                  )}
                </div>

                {inc.resolution_notes && (
                  <div className="mt-3 rounded-xl bg-emerald-50 border border-emerald-100 px-3.5 py-2 text-xs text-emerald-800">
                    <strong>Resolution: </strong>
                    {inc.resolution_notes}
                  </div>
                )}

                {inc.status !== "resolved" && (isStaff || inc.reported_by === profile?.id) && (
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                    {isStaff && inc.status === "open" && (
                      <button
                        type="button"
                        onClick={() => handleAcknowledge(inc.id)}
                        className="rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                      >
                        Acknowledge
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setResolveTarget(inc)}
                      className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Mark Resolved
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {resolveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs"
            onClick={() => setResolveTarget(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-slate-900">Resolve Incident</h3>
              <button
                type="button"
                onClick={() => setResolveTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
              >
                <XIcon className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleResolveSubmit} className="space-y-4">
              <textarea
                rows={3}
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                placeholder="Describe action taken to resolve this incident..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResolveTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Confirm Resolution
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
