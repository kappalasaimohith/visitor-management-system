import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { apiFetch } from "../utils/api";
import { EyeIcon, EyeOffIcon, ShieldCheckIcon } from "../components/Icons";
import { useToast } from "../components/ToastContext";

const ROLE_OPTIONS = [
  { value: "resident", label: "Resident", desc: "Manage passes & approvals" },
  { value: "guard", label: "Guard", desc: "Check-in & gate operations" },
  { value: "admin", label: "Admin", desc: "Full community control" },
];

export default function Register() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [householdMode, setHouseholdMode] = useState("create"); // create | join
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    flatNo: "",
    block: "",
    householdName: "",
    joinCode: "",
    role: "resident",
  });
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [cooldownSec, setCooldownSec] = useState(0);

  const isResident = useMemo(() => formData.role === "resident", [formData.role]);

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    if (isResident && householdMode === "create" && !formData.flatNo.trim()) {
      setError("Flat / Room No is required for residents (e.g., R-101).");
      setLoading(false);
      return;
    }

    if (isResident && householdMode === "join" && !formData.joinCode.trim()) {
      setError("Enter the 6-character Household Invite Code from a family member.");
      setLoading(false);
      return;
    }

    if (formData.password.length < 6) {
      setError("Password must be at least 6 characters long.");
      setLoading(false);
      return;
    }

    try {
      const { data: authData, error: signUpError } = await supabase.auth.signUp({
        email: formData.email.trim(),
        password: formData.password,
        options: {
          emailRedirectTo: window.location.origin + "/",
          data: {
            name: formData.name.trim(),
            phone: formData.phone.trim(),
            role: formData.role,
            flat_no: isResident && householdMode === "create" ? formData.flatNo.trim().toUpperCase() : null,
            block: isResident && householdMode === "create" ? formData.block.trim() : null,
            household_name:
              isResident && householdMode === "create"
                ? formData.householdName.trim() || `${formData.name.trim()}'s Household`
                : null,
            join_code:
              isResident && householdMode === "join" ? formData.joinCode.trim().toUpperCase() : null,
          },
        },
      });

      if (signUpError) throw signUpError;

      if (authData?.session && authData?.user) {
        const userId = authData.user.id;
        const { data: existingUser } = await supabase
          .from("users")
          .select("id, household_id")
          .eq("id", userId)
          .maybeSingle();

        if (!existingUser) {
          let householdId = null;
          if (isResident && householdMode === "create") {
            const { data: hhData } = await supabase
              .from("households")
              .insert([
                {
                  name: formData.householdName.trim() || `${formData.name.trim()}'s Household`,
                  flat_no: formData.flatNo.trim().toUpperCase(),
                  block: formData.block.trim() || null,
                },
              ])
              .select("id")
              .maybeSingle();
            householdId = hhData?.id || null;
          }

          await supabase.from("users").upsert([
            {
              id: userId,
              display_name: formData.name.trim(),
              email: formData.email.trim(),
              phone: formData.phone.trim() || null,
              household_id: householdId,
              role: formData.role,
              roles: [formData.role],
            },
          ]);

          if (isResident && householdMode === "join" && formData.joinCode.trim()) {
            await apiFetch("/api/households/join", {
              method: "POST",
              body: JSON.stringify({ join_code: formData.joinCode.trim().toUpperCase() }),
            }).catch(() => null);
          }
        }

        toast.success("Account created! Welcome to GateFlow.");
        navigate("/dashboard", { replace: true });
        return;
      }

      toast.success("Account created! Check your email to confirm your address before signing in.");
      navigate("/", { replace: true });
    } catch (err) {
      console.error(err);
      const msg = err?.message || "Registration failed";
      setError(msg);
      if (msg.includes("40 seconds") || err?.status === 429) {
        let remaining = 40;
        setCooldownSec(remaining);
        const interval = setInterval(() => {
          remaining -= 1;
          setCooldownSec(Math.max(remaining, 0));
          if (remaining <= 0) clearInterval(interval);
        }, 1000);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      <div className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 p-12 text-white relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="flex items-center gap-3 relative z-10">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20">
            <ShieldCheckIcon className="w-6 h-6 text-indigo-300" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight">GateFlow VMS</span>
            <span className="block text-xs text-indigo-200/80">Smart Community Security</span>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-5">
          <h2 className="text-4xl font-bold tracking-tight leading-tight">
            Set up your residence or gate desk in seconds.
          </h2>
          <p className="text-slate-300 leading-relaxed">
            Create a new unit or join your family&apos;s household using an invite code so everyone shares visitor passes and parcel alerts.
          </p>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          Protected with Supabase Auth & Row Level Security
        </p>
      </div>

      <div className="flex items-center justify-center p-6 sm:p-10 bg-slate-50/50">
        <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-900/5">
          <div className="mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Create your account</h1>
            <p className="text-sm text-slate-500 mt-1">Choose your role and complete your profile</p>
          </div>

          {error && (
            <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
                Account Role
              </label>
              <div className="grid grid-cols-3 gap-2">
                {ROLE_OPTIONS.map((r) => {
                  const selected = formData.role === r.value;
                  return (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => setFormData((prev) => ({ ...prev, role: r.value }))}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        selected
                          ? "border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-100"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={`block text-xs font-bold ${
                          selected ? "text-indigo-700" : "text-slate-900"
                        }`}
                      >
                        {r.label}
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5 leading-tight">
                        {r.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                  placeholder="Aarav Kumar"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Phone Number
                </label>
                <input
                  type="tel"
                  name="phone"
                  value={formData.phone}
                  onChange={handleChange}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                  placeholder="+91 98765 43210"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                placeholder="you@example.com"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPw ? "text" : "password"}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 pr-11 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                  placeholder="Minimum 6 characters"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  {showPw ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {isResident && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Household Setup
                  </p>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setHouseholdMode("create")}
                      className={`rounded-md px-2.5 py-1 ${
                        householdMode === "create" ? "bg-slate-900 text-white" : "text-slate-600"
                      }`}
                    >
                      New Unit
                    </button>
                    <button
                      type="button"
                      onClick={() => setHouseholdMode("join")}
                      className={`rounded-md px-2.5 py-1 ${
                        householdMode === "join" ? "bg-slate-900 text-white" : "text-slate-600"
                      }`}
                    >
                      Join with Code
                    </button>
                  </div>
                </div>

                {householdMode === "join" ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      6-Character Household Invite Code *
                    </label>
                    <input
                      name="joinCode"
                      value={formData.joinCode}
                      onChange={handleChange}
                      maxLength={8}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-mono uppercase tracking-wider outline-none focus:border-indigo-400"
                      placeholder="e.g. K7M9P2"
                      required
                    />
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Flat / Unit No *
                        </label>
                        <input
                          name="flatNo"
                          value={formData.flatNo}
                          onChange={handleChange}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-mono uppercase outline-none focus:border-indigo-400"
                          placeholder="R-101"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Tower / Block
                        </label>
                        <input
                          name="block"
                          value={formData.block}
                          onChange={handleChange}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-400"
                          placeholder="Tower A"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Household Name (Optional)
                      </label>
                      <input
                        type="text"
                        name="householdName"
                        value={formData.householdName}
                        onChange={handleChange}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-400"
                        placeholder="Kumar Family"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || cooldownSec > 0}
              className="w-full rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:bg-slate-400"
            >
              {loading
                ? "Creating Account..."
                : cooldownSec > 0
                ? `Please wait ${cooldownSec}s`
                : "Create Account"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-500">
            Already registered?{" "}
            <Link to="/" className="font-semibold text-indigo-600 hover:underline">
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
