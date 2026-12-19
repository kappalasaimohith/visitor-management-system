import { useCallback, useEffect, useMemo, useState } from "react";
import AppShell from "../components/AppShell";
import { apiFetch } from "../utils/api";
import { useToast } from "../components/ToastContext";
import { BuildingIcon, PlusIcon, SearchIcon, TrashIcon, UserCogIcon, UsersIcon, XIcon } from "../components/Icons";

export default function AdminConsole() {
  const { toast } = useToast();
  const [tab, setTab] = useState("users"); // users | households | insights
  const [users, setUsers] = useState([]);
  const [households, setHouseholds] = useState([]);
  const [visitors, setVisitors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  const [hhModalOpen, setHhModalOpen] = useState(false);
  const [hhForm, setHhForm] = useState({ name: "", flat_no: "", block: "", intercom_ext: "" });
  const [savingHh, setSavingHh] = useState(false);

  const [memberModalHh, setMemberModalHh] = useState(null);
  const [hhMembersData, setHhMembersData] = useState({ members: [], directoryMembers: [] });
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [newMember, setNewMember] = useState({ full_name: "", relation: "Family", phone: "" });
  const [savingMember, setSavingMember] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, hRes, vRes] = await Promise.all([
        apiFetch("/api/users"),
        apiFetch("/api/households"),
        apiFetch("/api/visitors?limit=500"),
      ]);
      setUsers(uRes.users || []);
      setHouseholds(hRes.households || []);
      setVisitors(vRes.visitors || []);
    } catch (err) {
      toast.error(err.message || "Failed to load admin console");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const updateUser = async (userId, updates) => {
    try {
      await apiFetch(`/api/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
      toast.success("User updated");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateHousehold = async (e) => {
    e.preventDefault();
    if (!hhForm.name.trim()) return;
    setSavingHh(true);
    try {
      await apiFetch("/api/households", {
        method: "POST",
        body: JSON.stringify(hhForm),
      });
      toast.success("Household created");
      setHhModalOpen(false);
      setHhForm({ name: "", flat_no: "", block: "", intercom_ext: "" });
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingHh(false);
    }
  };

  const openMembersModal = async (hh) => {
    setMemberModalHh(hh);
    setLoadingMembers(true);
    try {
      const res = await apiFetch(`/api/households/${hh.id}/members`);
      setHhMembersData({
        members: res.members || [],
        directoryMembers: res.directoryMembers || [],
      });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingMembers(false);
    }
  };

  const handleAdminAddMember = async (e) => {
    e.preventDefault();
    if (!memberModalHh || !newMember.full_name.trim()) return;
    setSavingMember(true);
    try {
      await apiFetch("/api/households/members", {
        method: "POST",
        body: JSON.stringify({ ...newMember, household_id: memberModalHh.id }),
      });
      toast.success("Household member added");
      setNewMember({ full_name: "", relation: "Family", phone: "" });
      await openMembersModal(memberModalHh);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingMember(false);
    }
  };

  const handleAdminRemoveMember = async (memberId) => {
    try {
      await apiFetch(`/api/households/members/${memberId}`, { method: "DELETE" });
      toast.success("Member removed");
      if (memberModalHh) await openMembersModal(memberModalHh);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      `${u.display_name} ${u.email || ""} ${u.role} ${u.household?.flat_no || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [users, query]);

  const filteredHouseholds = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return households;
    return households.filter((h) =>
      `${h.name} ${h.flat_no || ""} ${h.block || ""}`.toLowerCase().includes(q)
    );
  }, [households, query]);

  const insights = useMemo(() => {
    const byType = {};
    const byStatus = {};
    for (const v of visitors) {
      const t = v.visitor_type || "guest";
      byType[t] = (byType[t] || 0) + 1;
      byStatus[v.status] = (byStatus[v.status] || 0) + 1;
    }
    return { total: visitors.length, byType, byStatus };
  }, [visitors]);

  return (
    <AppShell
      title="Community Admin"
      subtitle="Manage residents, security guards, apartment households, and traffic insights."
      actions={
        <button
          type="button"
          onClick={() => setHhModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm"
        >
          <PlusIcon className="w-4 h-4" />
          Add Household
        </button>
      }
    >
      {/* Tabs + Search */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "users", label: `Users & Roles (${users.length})` },
            { id: "households", label: `Households (${households.length})` },
            { id: "insights", label: "Traffic Insights" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                tab === t.id
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab !== "insights" && (
          <div className="relative w-full sm:w-72">
            <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tab === "users" ? "Search name, email, role..." : "Search flat or name..."}
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-4 py-2 text-sm outline-none focus:border-indigo-400"
            />
          </div>
        )}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading community directory...
        </div>
      ) : tab === "users" ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Member
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Role
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Assigned Household
                  </th>
                  <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Account Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold">
                          <UserCogIcon className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900">{u.display_name}</p>
                          <p className="text-xs text-slate-500">{u.email || u.phone || "—"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <select
                        value={u.role || "resident"}
                        onChange={(e) => updateUser(u.id, { role: e.target.value })}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold capitalize outline-none focus:border-indigo-400"
                      >
                        <option value="resident">Resident</option>
                        <option value="guard">Guard</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="px-5 py-3.5">
                      <select
                        value={u.household_id || ""}
                        onChange={(e) =>
                          updateUser(u.id, { household_id: e.target.value || null })
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400 max-w-[200px]"
                      >
                        <option value="">None (Guard / Admin)</option>
                        {households.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.flat_no ? `${h.flat_no} — ` : ""}
                            {h.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => updateUser(u.id, { is_active: u.is_active === false })}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                          u.is_active === false
                            ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
                            : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
                        }`}
                      >
                        {u.is_active === false ? "Suspended" : "Active"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === "households" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredHouseholds.map((h) => (
            <div key={h.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                    <BuildingIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900">{h.name}</h3>
                    <p className="text-xs text-slate-500">
                      {h.block || "Main Block"}
                      {h.intercom_ext ? ` • Ext ${h.intercom_ext}` : ""}
                    </p>
                  </div>
                </div>
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold text-white">
                  {h.flat_no || "N/A"}
                </span>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Members: <strong className="text-slate-800">{h.total_members ?? h.resident_count}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => openMembersModal(h)}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <UsersIcon className="w-3.5 h-3.5" />
                  Manage Members
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h3 className="text-base font-bold text-slate-900 mb-4">Visitors by Category</h3>
            <div className="space-y-3">
              {Object.entries(insights.byType).map(([type, count]) => {
                const pct = insights.total ? Math.round((count / insights.total) * 100) : 0;
                return (
                  <div key={type}>
                    <div className="flex justify-between text-xs font-medium mb-1">
                      <span className="capitalize text-slate-700">{type}</span>
                      <span className="tabular-nums text-slate-500">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-600"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              {insights.total === 0 && (
                <p className="text-xs text-slate-400">No visitor traffic data yet.</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h3 className="text-base font-bold text-slate-900 mb-4">Visitors by Status</h3>
            <div className="space-y-3">
              {Object.entries(insights.byStatus).map(([status, count]) => {
                const pct = insights.total ? Math.round((count / insights.total) * 100) : 0;
                return (
                  <div key={status}>
                    <div className="flex justify-between text-xs font-medium mb-1">
                      <span className="capitalize text-slate-700">{status.replace(/_/g, " ")}</span>
                      <span className="tabular-nums text-slate-500">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              {insights.total === 0 && (
                <p className="text-xs text-slate-400">No visitor status data yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {hhModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs"
            onClick={() => setHhModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">Add Household</h3>
              <button
                type="button"
                onClick={() => setHhModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
              >
                <XIcon className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateHousehold} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Household Name *
                </label>
                <input
                  value={hhForm.name}
                  onChange={(e) => setHhForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Verma Family"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Flat / Unit No
                  </label>
                  <input
                    value={hhForm.flat_no}
                    onChange={(e) =>
                      setHhForm((f) => ({ ...f, flat_no: e.target.value.toUpperCase() }))
                    }
                    placeholder="R-302"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono uppercase outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Block / Tower
                  </label>
                  <input
                    value={hhForm.block}
                    onChange={(e) => setHhForm((f) => ({ ...f, block: e.target.value }))}
                    placeholder="Tower B"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Intercom Extension
                </label>
                <input
                  value={hhForm.intercom_ext}
                  onChange={(e) => setHhForm((f) => ({ ...f, intercom_ext: e.target.value }))}
                  placeholder="3201"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setHhModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingHh}
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {savingHh ? "Creating..." : "Create Household"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {memberModalHh && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs"
            onClick={() => setMemberModalHh(null)}
          />
          <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {memberModalHh.flat_no ? `${memberModalHh.flat_no} — ` : ""}
                  {memberModalHh.name}
                </h3>
                <p className="text-xs text-slate-500">Add or remove household members without requiring separate logins.</p>
              </div>
              <button
                type="button"
                onClick={() => setMemberModalHh(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
              >
                <XIcon className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAdminAddMember} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 mb-4 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  value={newMember.full_name}
                  onChange={(e) => setNewMember((f) => ({ ...f, full_name: e.target.value }))}
                  placeholder="Full name *"
                  className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none"
                  required
                />
                <select
                  value={newMember.relation}
                  onChange={(e) => setNewMember((f) => ({ ...f, relation: e.target.value }))}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
                >
                  <option value="Family">Family</option>
                  <option value="Spouse">Spouse</option>
                  <option value="Child">Child</option>
                  <option value="Parent">Parent</option>
                  <option value="Tenant">Tenant</option>
                  <option value="Roommate">Roommate</option>
                </select>
              </div>
              <div className="flex gap-2">
                <input
                  value={newMember.phone}
                  onChange={(e) => setNewMember((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="Phone (optional)"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none"
                />
                <button
                  type="submit"
                  disabled={savingMember}
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {savingMember ? "Adding..." : "Add Member"}
                </button>
              </div>
            </form>

            {loadingMembers ? (
              <p className="text-xs text-slate-500 py-4 text-center">Loading members...</p>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                {hhMembersData.members.map((u) => (
                  <div key={u.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">{u.display_name}</p>
                      <p className="text-[11px] text-slate-500">{u.email || u.phone}</p>
                    </div>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Portal Account
                    </span>
                  </div>
                ))}
                {hhMembersData.directoryMembers.map((m) => (
                  <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">
                        {m.full_name}{" "}
                        <span className="text-[11px] font-normal text-slate-500">({m.relation})</span>
                      </p>
                      {m.phone && <p className="text-[11px] text-slate-500">{m.phone}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAdminRemoveMember(m.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {hhMembersData.members.length === 0 && hhMembersData.directoryMembers.length === 0 && (
                  <p className="text-xs text-slate-400 py-4 text-center">No members in this household.</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
