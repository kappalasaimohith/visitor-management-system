import { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { useNavigate, Link } from "react-router-dom";
import { useToast } from "../components/ToastContext";
import {
  BadgeCheckIcon,
  EyeIcon,
  EyeOffIcon,
  PackageIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "../components/Icons";

export default function Login() {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [info, setInfo] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const checkSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session) navigate("/dashboard", { replace: true });
    };
    checkSession();

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        navigate("/profile", { replace: true });
      } else if (session) {
        navigate("/dashboard", { replace: true });
      }
    });

    return () => listener.subscription.unsubscribe();
  }, [navigate]);

  const handleLogin = async (e) => {
    e?.preventDefault?.();
    if (loading) return;

    if (!email.trim() || !password) {
      setInfo("Please enter both your email and password.");
      return;
    }

    setLoading(true);
    setInfo("");

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        if (error.message === "Invalid login credentials") {
          setInfo("Invalid email or password. Please check your credentials and try again.");
        } else {
          setInfo(error.message);
        }
      } else {
        navigate("/dashboard", { replace: true });
      }
    } catch (err) {
      console.error(err);
      setInfo("Login failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!email.trim()) {
      setInfo("Enter your email address to receive a password reset link.");
      return;
    }
    setLoading(true);
    setInfo("");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/profile`,
      });
      if (error) throw error;
      toast.success("Password reset link sent — check your inbox.");
      setResetMode(false);
    } catch (err) {
      setInfo(err.message || "Could not send reset email.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      <div className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 p-12 text-white relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-sky-500/15 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20 backdrop-blur-sm">
            <ShieldCheckIcon className="w-6 h-6 text-indigo-300" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight">GateFlow VMS</span>
            <span className="block text-xs text-indigo-200/80">Smart Community Security</span>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <h2 className="text-4xl font-bold tracking-tight leading-tight">
            Seamless gate access for modern residential communities.
          </h2>
          <p className="text-slate-300 text-base leading-relaxed">
            Pre-approve guests with 6-character digital passes, verify walk-ins in real time, track gate parcels, monitor watchlists, and respond to SOS alerts.
          </p>

          <div className="grid grid-cols-1 gap-3.5 pt-4">
            <div className="flex items-center gap-3 rounded-2xl bg-white/5 border border-white/10 p-3.5">
              <BadgeCheckIcon className="w-5 h-5 text-emerald-300 shrink-0" />
              <span className="text-sm text-slate-200">Instant digital pass codes & trusted visitor presets</span>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-white/5 border border-white/10 p-3.5">
              <PackageIcon className="w-5 h-5 text-amber-300 shrink-0" />
              <span className="text-sm text-slate-200">Real-time parcel desk, watchlist & SOS desk</span>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-white/5 border border-white/10 p-3.5">
              <SparklesIcon className="w-5 h-5 text-indigo-300 shrink-0" />
              <span className="text-sm text-slate-200">Natural-language AI Security Copilot</span>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          Role-based portals for Residents, Security Guards & Administrators
        </p>
      </div>

      <div className="flex items-center justify-center p-6 sm:p-10 bg-slate-50/50">
        <div className="w-full max-w-md rounded-3xl border border-slate-200/90 bg-white p-8 shadow-xl shadow-slate-900/5">
          <div className="lg:hidden flex items-center gap-2.5 mb-6">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <ShieldCheckIcon className="w-5 h-5" />
            </div>
            <span className="text-base font-bold text-slate-900">GateFlow VMS</span>
          </div>

          <div className="mb-7">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {resetMode ? "Reset your password" : "Welcome back"}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {resetMode
                ? "Enter your account email and we will send a recovery link"
                : "Sign in to access your community portal"}
            </p>
          </div>

          {info && (
            <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {info}
            </div>
          )}

          {resetMode ? (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:bg-slate-400"
              >
                {loading ? "Sending..." : "Send Reset Link"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setInfo("");
                }}
                className="w-full text-center text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Back to Sign In
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                  placeholder="you@example.com"
                  value={email}
                  autoComplete="email"
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(true);
                      setInfo("");
                    }}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 pr-12 text-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                    type={showPw ? "text" : "password"}
                    placeholder="Enter your password"
                    value={password}
                    autoComplete="current-password"
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label={showPw ? "Hide password" : "Show password"}
                  >
                    {showPw ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:bg-slate-400"
              >
                {loading ? "Signing in..." : "Sign In"}
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-sm text-slate-500">
            New to the community?{" "}
            <Link to="/register" className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
