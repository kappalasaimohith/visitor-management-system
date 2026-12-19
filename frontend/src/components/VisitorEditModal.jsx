import { useEffect, useState } from "react";
import { apiFetch } from "../utils/api";
import { useToast } from "./ToastContext";
import { XIcon } from "./Icons";

function toLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export default function VisitorEditModal({ visitor, role, onClose, onSaved }) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    purpose: "",
    visitor_type: "guest",
    company: "",
    vehicle_no: "",
    guest_count: 1,
    scheduled_from: "",
    scheduled_to: "",
    notes: "",
  });

  useEffect(() => {
    if (!visitor) return;
    setForm({
      name: visitor.name || "",
      phone: visitor.phone || "",
      purpose: visitor.purpose || "",
      visitor_type: visitor.visitor_type || "guest",
      company: visitor.company || "",
      vehicle_no: visitor.vehicle_no || "",
      guest_count: visitor.guest_count || 1,
      scheduled_from: toLocalInput(visitor.scheduled_from),
      scheduled_to: toLocalInput(visitor.scheduled_to),
      notes: visitor.notes || "",
    });
  }, [visitor]);

  if (!visitor) return null;

  const isGuardOnly = role === "guard";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = isGuardOnly
        ? {
            vehicle_no: form.vehicle_no.trim().toUpperCase() || null,
            notes: form.notes.trim() || null,
          }
        : {
            name: form.name.trim(),
            phone: form.phone.trim() || null,
            purpose: form.purpose.trim() || null,
            visitor_type: form.visitor_type,
            company: form.company.trim() || null,
            vehicle_no: form.vehicle_no.trim().toUpperCase() || null,
            guest_count: Number(form.guest_count) || 1,
            scheduled_from: form.scheduled_from ? new Date(form.scheduled_from).toISOString() : null,
            scheduled_to: form.scheduled_to ? new Date(form.scheduled_to).toISOString() : null,
            notes: form.notes.trim() || null,
          };

      await apiFetch(`/api/visitors/${visitor.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      toast.success("Visitor details updated");
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err.message || "Could not update visitor");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {isGuardOnly ? "Update Gate Details" : "Edit Visitor Pass"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {visitor.name} • Pass {visitor.pass_code || "—"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
          >
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isGuardOnly && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Name *
                  </label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-400"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Phone
                  </label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Type
                  </label>
                  <select
                    value={form.visitor_type}
                    onChange={(e) => setForm((f) => ({ ...f, visitor_type: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="guest">Guest</option>
                    <option value="delivery">Delivery</option>
                    <option value="cab">Cab / Taxi</option>
                    <option value="service">Service</option>
                    <option value="contractor">Contractor</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Company
                  </label>
                  <input
                    value={form.company}
                    onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Purpose
                </label>
                <input
                  value={form.purpose}
                  onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Scheduled From
                  </label>
                  <input
                    type="datetime-local"
                    value={form.scheduled_from}
                    onChange={(e) => setForm((f) => ({ ...f, scheduled_from: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Scheduled Until
                  </label>
                  <input
                    type="datetime-local"
                    value={form.scheduled_to}
                    onChange={(e) => setForm((f) => ({ ...f, scheduled_to: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none"
                  />
                </div>
              </div>
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Vehicle Number
              </label>
              <input
                value={form.vehicle_no}
                onChange={(e) =>
                  setForm((f) => ({ ...f, vehicle_no: e.target.value.toUpperCase() }))
                }
                placeholder="KA-01-AB-1234"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono uppercase outline-none"
              />
            </div>
            {!isGuardOnly && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Guests Count
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={form.guest_count}
                  onChange={(e) => setForm((f) => ({ ...f, guest_count: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Gate Notes
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
