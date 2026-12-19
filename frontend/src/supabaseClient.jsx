import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export const getUserProfile = async () => {
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session) return null;

  const authUser = sessionData.session.user;
  const userId = authUser.id;
  const { data, error } = await supabase
    .from("users")
    .select("id, display_name, email, phone, role, roles, household_id, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (error) console.error("getUserProfile error:", error);

  if (!data) {
    return {
      id: userId,
      display_name: authUser.user_metadata?.name || authUser.email,
      email: authUser.email,
      phone: authUser.user_metadata?.phone || null,
      role: authUser.user_metadata?.role || "resident",
      household_id: null,
      household: null,
      is_active: true,
    };
  }

  const normalizedRole =
    data.role || (Array.isArray(data.roles) && data.roles[0]) || "resident";

  if (data.household_id) {
    const { data: hh, error: hhErr } = await supabase
      .from("households")
      .select("id, flat_no, name, block, intercom_ext")
      .eq("id", data.household_id)
      .maybeSingle();
    if (hhErr) console.error("Error fetching household", hhErr);
    return { ...data, role: normalizedRole, household: hh || null };
  }

  return { ...data, role: normalizedRole, household: null };
};
