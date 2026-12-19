import { useEffect, useState } from "react";
import { supabase } from "../supabaseClient";
import { useNavigate } from "react-router-dom";

export default function ProtectedRoute({ children, allowedRoles }) {
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;

    const checkAuth = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        if (active) navigate("/", { replace: true });
        return;
      }

      const { data: userRow, error } = await supabase
        .from("users")
        .select("role, roles, is_active")
        .eq("id", session.user.id)
        .maybeSingle();

      if (userRow?.is_active === false) {
        await supabase.auth.signOut();
        if (active) navigate("/", { replace: true });
        return;
      }

      if (allowedRoles && allowedRoles.length > 0) {
        const userRole =
          userRow?.role ||
          (Array.isArray(userRow?.roles) && userRow.roles[0]) ||
          session.user.user_metadata?.role;
        if (error || !userRole || !allowedRoles.includes(userRole)) {
          if (active) navigate("/dashboard", { replace: true });
          return;
        }
      }

      if (active) setLoading(false);
    };

    checkAuth();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) navigate("/", { replace: true });
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [navigate, allowedRoles]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="w-full max-w-xs rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
          <div className="flex items-center gap-3.5">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-600" />
            <div>
              <p className="text-sm font-semibold text-slate-900">GateFlow VMS</p>
              <p className="text-xs text-slate-500">Verifying your session…</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return children;
}
