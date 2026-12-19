import { useCallback, useEffect, useState } from "react";
import AppShell from "../components/AppShell";
import { apiFetch } from "../utils/api";
import { supabase } from "../supabaseClient";
import { useToast } from "../components/ToastContext";
import {
  BuildingIcon,
  CopyIcon,
  KeyIcon,
  PlusIcon,
  RefreshIcon,
  ShieldCheckIcon,
  TrashIcon,
  UsersIcon,
  XIcon,
} from "../components/Icons";

const RELATIONS = ["Spouse", "Child", "Parent", "Sibling", "Roommate", "Tenant", "Other"];

export default function Profile() {
  const { toast, confirm } = useToast();
  const [profile, setProfile] = useState(null);
  const [members, setMembers] = useState([]);
  const [directoryMembers, setDirectoryMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [addingMember, setAddingMember] = useState(false);
  const [savingMember, setSavingMember] = useState(false);
  const [memberForm, setMemberForm] = useState({
    full_name: "",
    relation: "Spouse",
    phone: "",
    notes: "",
  });

  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [joining, setJoining] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [updatingPw, setUpdatingPw] = useState(false);

  const [form, setForm] = useState({
    display_name: "",
    phone: "",
    flat_no: "",
    block: "",
    household_name: "",
    intercom_ext: "",
  });

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const [data, membersRes] = await Promise.all([
        apiFetch("/api/users/profile"),
        apiFetch("/api/households/mine/members").catch(() => ({ members: [], directoryMembers: [] })),
      ]);
      const u = data.user;
      setProfile(u);
      setMembers(membersRes.members || []);
      setDirectoryMembers(membersRes.directoryMembers || []);
      setForm({
        display_name: u.display_name || "",
        phone: u.phone || "",
        flat_no: u.household?.flat_no || "",
        block: u.household?.block || "",
        household_name: u.household?.name || "",
        intercom_ext: u.household?.intercom_ext || "",
      });
    } catch (err) {
      toast.error(err.message || "Failed to load profile");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await apiFetch("/api/users/profile", {
        method: "PATCH",
        body: JSON.stringify(form),
      });
      setProfile(data.user);
      toast.success("Profile updated successfully");
    } catch (err) {
      toast.error(err.message || "Could not update profile");
    } finally {
      setSaving(false);
    }
  };

  const handleJoinHousehold = async (e) => {
    e.preventDefault();
    if (!joinCodeInput.trim()) return;
    setJoining(true);
    try {
      await apiFetch("/api/households/join", {
        method: "POST",
        body: JSON.stringify({ join_code: joinCodeInput.trim().toUpperCase() }),
      });
      toast.success("Joined household successfully");
      setJoinCodeInput("");
      loadProfile();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setJoining(false);
    }
  };

  const handleRegenerateInvite = async () => {
    if (!profile?.household?.id) return;
    try {
      const res = await apiFetch(`/api/households/${profile.household.id}`, {
        method: "PATCH",
        body: JSON.stringify({ regenerate_code: true }),
      });
      setProfile((prev) => ({ ...prev, household: res.household }));
      toast.success("Household invite code regenerated");
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCopyInvite = async () => {
    const code = profile?.household?.join_code;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Invite code ${code} copied`);
    } catch {
      toast.error("Could not copy code");
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error("New password must be at least 6 characters.");
      return;
    }
    setUpdatingPw(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast.success("Password updated successfully");
      setNewPassword("");
    } catch (err) {
      toast.error(err.message || "Could not update password");
    } finally {
      setUpdatingPw(false);
    }
  };

  const handleDeleteAccount = async () => {
    const ok = await confirm({
      title: "Delete Account Permanently?",
      message:
        "This will permanently delete your GateFlow account and sign you out across all devices. This action cannot be undone.",
      confirmText: "Delete My Account",
      danger: true,
    });
    if (!ok) return;

    try {
      await apiFetch("/api/users/delete", { method: "POST" });
      await supabase.auth.signOut({ scope: "global" });
      localStorage.clear();
      sessionStorage.clear();
      window.location.href = "/";
    } catch (err) {
      toast.error(err.message || "Failed to delete account");
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!memberForm.full_name.trim()) {
      toast.error("Member name is required");
      return;
    }
    setSavingMember(true);
    try {
      await apiFetch("/api/households/members", {
        method: "POST",
        body: JSON.stringify(memberForm),
      });
      toast.success(`${memberForm.full_name.trim()} added to household`);
      setMemberForm({ full_name: "", relation: "Spouse", phone: "", notes: "" });
      setAddingMember(false);
      loadProfile();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingMember(false);
    }
  };

  const handleRemoveMember = async (m) => {
    const ok = await confirm({
      title: "Remove Household Member?",
      message: `Remove ${m.full_name} from your household directory?`,
      confirmText: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/households/members/${m.id}`, { method: "DELETE" });
      toast.success("Member removed");
      loadProfile();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const initial = (profile?.display_name?.trim()?.[0] || "U").toUpperCase();

  return (
    <AppShell
      title="Account & Household"
      subtitle="Manage your personal contact information, household sharing, and security credentials."
    >
      {loading ? (
        <div className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-8 animate-pulse space-y-4">
          <div className="h-14 w-14 rounded-full bg-slate-100" />
          <div className="h-10 bg-slate-100 rounded-xl" />
          <div className="h-10 bg-slate-100 rounded-xl" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-indigo-600 to-slate-900 text-white flex items-center justify-center text-xl font-bold shadow-sm">
                  {initial}
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{profile?.display_name}</h2>
                  <p className="text-sm text-slate-500">{profile?.email}</p>
                </div>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200 px-3 py-1 text-xs font-semibold text-indigo-700 capitalize self-start sm:self-center">
                <ShieldCheckIcon className="w-3.5 h-3.5" />
                {profile?.role}
              </div>
            </div>

            <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
              <h3 className="text-base font-semibold text-slate-900">Personal Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                    Display Name
                  </label>
                  <input
                    value={form.display_name}
                    onChange={(e) => setForm((f) => ({ ...f, display_name: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                    Phone Number
                  </label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                  />
                </div>
              </div>

              {profile?.role === "resident" && (
                <div className="pt-4 border-t border-slate-100 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <BuildingIcon className="w-4 h-4 text-indigo-600" />
                    Household Configuration
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                        Household Name
                      </label>
                      <input
                        value={form.household_name}
                        onChange={(e) => setForm((f) => ({ ...f, household_name: e.target.value }))}
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                        Flat / Unit No
                      </label>
                      <input
                        value={form.flat_no}
                        onChange={(e) => setForm((f) => ({ ...f, flat_no: e.target.value.toUpperCase() }))}
                        placeholder="R-101"
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-mono uppercase outline-none focus:border-indigo-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                        Block / Tower
                      </label>
                      <input
                        value={form.block}
                        onChange={(e) => setForm((f) => ({ ...f, block: e.target.value }))}
                        placeholder="Tower A"
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                        Intercom Ext
                      </label>
                      <input
                        value={form.intercom_ext}
                        onChange={(e) => setForm((f) => ({ ...f, intercom_ext: e.target.value }))}
                        placeholder="1101"
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-mono outline-none focus:border-indigo-400"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>

            {/* Change Password */}
            <form onSubmit={handlePasswordChange} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <KeyIcon className="w-4 h-4 text-indigo-600" />
                Change Password
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password (min 6 chars)"
                  className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400"
                />
                <button
                  type="submit"
                  disabled={updatingPw || !newPassword}
                  className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {updatingPw ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-rose-900">Delete Account</h3>
                <p className="text-xs text-rose-700/80 mt-0.5">
                  Permanently remove your login credentials and personal account access.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition shrink-0"
              >
                <TrashIcon className="w-4 h-4" />
                Delete Account
              </button>
            </div>
          </div>

          {/* Right Column: Family Invite & Members */}
          {profile?.role === "resident" && (
            <div className="space-y-6">
              {profile?.household && (
                <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-5 space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                    Household Invite Code
                  </p>
                  <p className="text-xs text-slate-600">
                    Share this code with family members so they join <strong>{profile.household.flat_no || profile.household.name}</strong> upon registration.
                  </p>
                  <div className="flex items-center justify-between rounded-xl bg-white border border-indigo-200 px-3.5 py-2.5">
                    <span className="font-mono text-lg font-bold tracking-widest text-slate-900">
                      {profile.household.join_code || "—"}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleCopyInvite}
                        className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-50"
                        title="Copy invite code"
                      >
                        <CopyIcon className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleRegenerateInvite}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                        title="Regenerate code"
                      >
                        <RefreshIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <form onSubmit={handleJoinHousehold} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <p className="text-sm font-bold text-slate-900">Switch / Join Household</p>
                <p className="text-xs text-slate-500">
                  Have an invite code from another resident? Enter it to link your profile to their flat.
                </p>
                <div className="flex gap-2">
                  <input
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="INVITE CODE"
                    maxLength={8}
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono uppercase outline-none focus:border-indigo-400"
                  />
                  <button
                    type="submit"
                    disabled={joining || !joinCodeInput.trim()}
                    className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {joining ? "..." : "Join"}
                  </button>
                </div>
              </form>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <UsersIcon className="w-4 h-4 text-indigo-600" />
                    Household Members ({members.length + directoryMembers.length})
                  </div>
                  {profile?.household && (
                    <button
                      type="button"
                      onClick={() => setAddingMember((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      {addingMember ? <XIcon className="w-3.5 h-3.5" /> : <PlusIcon className="w-3.5 h-3.5" />}
                      {addingMember ? "Close" : "Add Member"}
                    </button>
                  )}
                </div>

                {addingMember && (
                  <form onSubmit={handleAddMember} className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5 space-y-2.5">
                    <input
                      value={memberForm.full_name}
                      onChange={(e) => setMemberForm((f) => ({ ...f, full_name: e.target.value }))}
                      placeholder="Member full name *"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-400"
                      required
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={memberForm.relation}
                        onChange={(e) => setMemberForm((f) => ({ ...f, relation: e.target.value }))}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
                      >
                        {RELATIONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <input
                        value={memberForm.phone}
                        onChange={(e) => setMemberForm((f) => ({ ...f, phone: e.target.value }))}
                        placeholder="Phone (optional)"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
                      />
                    </div>
                    <input
                      value={memberForm.notes}
                      onChange={(e) => setMemberForm((f) => ({ ...f, notes: e.target.value }))}
                      placeholder="Note (e.g. School bus / emergency contact)"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingMember}
                      className="w-full rounded-lg bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {savingMember ? "Adding..." : "Save Member"}
                    </button>
                  </form>
                )}

                <div className="divide-y divide-slate-100">
                  {members.map((m) => (
                    <div key={m.id} className="py-2.5 first:pt-0 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {m.display_name}
                          {m.id === profile?.id && (
                            <span className="ml-1.5 text-[10px] font-medium text-indigo-600">(You)</span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">{m.email || m.phone || "Portal Account"}</p>
                      </div>
                      <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                        Login
                      </span>
                    </div>
                  ))}

                  {directoryMembers.map((dm) => (
                    <div key={dm.id} className="py-2.5 last:pb-0 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-semibold text-slate-900 truncate">{dm.full_name}</p>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {dm.relation}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {dm.phone || dm.notes || "Household member"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(dm)}
                        className="shrink-0 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="Remove member"
                      >
                        <TrashIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}

                  {members.length === 0 && directoryMembers.length === 0 && (
                    <p className="text-xs text-slate-400">No members added yet.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
