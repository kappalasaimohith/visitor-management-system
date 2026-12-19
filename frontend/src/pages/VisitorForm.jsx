import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppShell from "../components/AppShell";
import PassCardModal from "../components/PassCardModal";
import { apiFetch, formatDateTime } from "../utils/api";
import { getUserProfile } from "../supabaseClient";
import { useToast } from "../components/ToastContext";
import { QrCodeIcon, SparklesIcon } from "../components/Icons";

const VISITOR_TYPES = [
  { value: "guest", label: "Guest" },
  { value: "delivery", label: "Delivery" },
  { value: "cab", label: "Cab / Taxi" },
  { value: "service", label: "Service" },
  { value: "contractor", label: "Contractor" },
];

const COMPANY_PRESETS = {
  delivery: ["Amazon", "Flipkart", "Swiggy", "Zomato", "BlueDart"],
  cab: ["Uber", "Ola", "Rapido"],
  service: ["Urban Company", "Electrician", "Plumber", "Internet Tech"],
};

function toLocalInputString(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export default function VisitorForm() {
  const { toast } = useToast();
  const [profile, setProfile] = useState(null);
  const [households, setHouseholds] = useState([]);
  const [selectedHouseholdId, setSelectedHouseholdId] = useState("");

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [purpose, setPurpose] = useState("");
  const [visitorType, setVisitorType] = useState("guest");
  const [company, setCompany] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [guestCount, setGuestCount] = useState(1);
  const [scheduledFrom, setScheduledFrom] = useState(() => toLocalInputString(new Date()));
  const [scheduledTo, setScheduledTo] = useState(() =>
    toLocalInputString(new Date(Date.now() + 4 * 60 * 60 * 1000))
  );
  const [notes, setNotes] = useState("");
  const [isPreapproved, setIsPreapproved] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [createdPass, setCreatedPass] = useState(null);

  useEffect(() => {
    (async () => {
      const p = await getUserProfile();
      setProfile(p);
      if (p?.role === "admin") {
        try {
          const res = await apiFetch("/api/households");
          setHouseholds(res.households || []);
          if (res.households?.[0]?.id) setSelectedHouseholdId(res.households[0].id);
        } catch {
          // ignore
        }
      }
    })();
  }, []);

  const applyTimePreset = (hoursFromNow, durationHours) => {
    const start = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
    const end = new Date(start.getTime() + durationHours * 60 * 60 * 1000);
    setScheduledFrom(toLocalInputString(start));
    setScheduledTo(toLocalInputString(end));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!name.trim()) {
      toast.error("Visitor name is required.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        phone: phone.trim() || null,
        purpose: purpose.trim() || `${visitorType.charAt(0).toUpperCase() + visitorType.slice(1)} visit`,
        visitor_type: visitorType,
        company: company.trim() || null,
        vehicle_no: vehicleNo.trim().toUpperCase() || null,
        guest_count: guestCount,
        scheduled_from: scheduledFrom ? new Date(scheduledFrom).toISOString() : null,
        scheduled_to: scheduledTo ? new Date(scheduledTo).toISOString() : null,
        notes: notes.trim() || null,
        is_preapproved: isPreapproved,
        ...(profile?.role === "admin" && selectedHouseholdId
          ? { host_household_id: selectedHouseholdId }
          : {}),
      };

      const res = await apiFetch("/api/visitors/create", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      toast.success(
        isPreapproved
          ? `Pre-approved pass created (${res.visitor.pass_code})`
          : "Visitor request submitted for approval"
      );
      if (res.watchlistWarning) {
        toast.info(
          `Watchlist Warning: ${res.watchlistWarning.name} — ${res.watchlistWarning.reason}`,
          "Security Alert"
        );
      }
      setCreatedPass(res.visitor);
      setName("");
      setPhone("");
      setPurpose("");
      setCompany("");
      setVehicleNo("");
      setGuestCount(1);
      setNotes("");
    } catch (err) {
      toast.error(err.message || "Failed to create visitor pass");
    } finally {
      setSubmitting(false);
    }
  };

  const presets = COMPANY_PRESETS[visitorType] || [];

  return (
    <AppShell
      title="Create Visitor Pass"
      subtitle="Pre-approve guests with an instant 6-character gate code or schedule an expected visit."
      actions={
        <Link
          to="/chat"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <SparklesIcon className="w-4 h-4 text-indigo-600" />
          Create via AI Copilot
        </Link>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form Column */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-6"
        >
          {/* Category Selector */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Visitor Category
            </label>
            <div className="flex flex-wrap gap-2">
              {VISITOR_TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setVisitorType(t.value)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                    visitorType === t.value
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-100"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {profile?.role === "admin" && households.length > 0 && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Host Household
              </label>
              <select
                value={selectedHouseholdId}
                onChange={(e) => setSelectedHouseholdId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400"
              >
                {households.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.flat_no ? `${h.flat_no} — ` : ""}
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Core Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Visitor Name *
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rohan Sharma"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Phone Number
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Purpose of Visit
              </label>
              <input
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="e.g. Dinner guest, Parcel drop, Plumbing"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Company / Platform (Optional)
              </label>
              <input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Amazon, Uber, Urban Company"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
              />
              {presets.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {presets.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setCompany(p)}
                      className="rounded-md bg-slate-100 hover:bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Vehicle Number (Optional)
              </label>
              <input
                value={vehicleNo}
                onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
                placeholder="KA-01-AB-1234"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-mono uppercase outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Group Size
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setGuestCount((c) => Math.max(1, c - 1))}
                  className="h-10 w-10 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50"
                >
                  −
                </button>
                <span className="w-10 text-center font-semibold tabular-nums text-slate-900">
                  {guestCount}
                </span>
                <button
                  type="button"
                  onClick={() => setGuestCount((c) => Math.min(25, c + 1))}
                  className="h-10 w-10 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Schedule Window */}
          <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Valid Entry Window
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyTimePreset(0, 2)}
                  className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  Now (2 hrs)
                </button>
                <button
                  type="button"
                  onClick={() => applyTimePreset(0, 12)}
                  className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  Today (12 hrs)
                </button>
                <button
                  type="button"
                  onClick={() => applyTimePreset(24, 8)}
                  className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  Tomorrow
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">From</label>
                <input
                  type="datetime-local"
                  value={scheduledFrom}
                  onChange={(e) => setScheduledFrom(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Until</label>
                <input
                  type="datetime-local"
                  value={scheduledTo}
                  onChange={(e) => setScheduledTo(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-400"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Gate Instructions / Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Ask guard to direct to Tower A elevator"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
            />
          </div>

          <label className="flex items-start gap-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={isPreapproved}
              onChange={(e) => setIsPreapproved(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div>
              <span className="block text-sm font-semibold text-slate-900">
                Pre-approve gate pass immediately
              </span>
              <span className="block text-xs text-slate-600">
                Generates an active 6-character code so security can check your guest in without calling you.
              </span>
            </div>
          </label>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm transition disabled:opacity-50"
            >
              {submitting
                ? "Creating Pass..."
                : isPreapproved
                ? "Generate Approved Pass"
                : "Submit Visitor Request"}
            </button>
          </div>
        </form>

        {/* Live Pass Preview Column */}
        <div className="space-y-4">
          <div className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-sm sticky top-8">
            <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 p-5 text-white">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-widest text-indigo-200">
                  Live Pass Preview
                </span>
                <QrCodeIcon className="w-5 h-5 text-indigo-300" />
              </div>
              <h3 className="mt-3 text-xl font-bold truncate">{name.trim() || "Visitor Name"}</h3>
              <p className="text-xs text-indigo-200 mt-0.5 capitalize">
                {visitorType} {company ? `• ${company}` : ""}
              </p>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-400">Destination</span>
                <span className="font-semibold text-slate-900">
                  {profile?.household?.flat_no || "Your Unit"}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-400">Initial Status</span>
                <span
                  className={`font-semibold ${
                    isPreapproved ? "text-emerald-600" : "text-amber-600"
                  }`}
                >
                  {isPreapproved ? "Pre-Approved" : "Pending Approval"}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-400">Group Size</span>
                <span className="font-semibold text-slate-900">{guestCount} person(s)</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-400">Vehicle</span>
                <span className="font-mono font-semibold text-slate-900">
                  {vehicleNo || "None"}
                </span>
              </div>
              <div className="pt-1 text-slate-500">
                Valid from <strong className="text-slate-800">{formatDateTime(scheduledFrom)}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      <PassCardModal visitor={createdPass} onClose={() => setCreatedPass(null)} />
    </AppShell>
  );
}
