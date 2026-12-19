import supabaseAdmin from '../supabaseClient.js';

export function getPrimaryRole(profile) {
  if (!profile) return null;
  if (profile.role) return profile.role;
  if (Array.isArray(profile.roles) && profile.roles.length > 0) return profile.roles[0];
  return null;
}

export function hasRole(profile, ...allowedRoles) {
  if (!profile) return false;
  const primary = getPrimaryRole(profile);
  if (primary && allowedRoles.includes(primary)) return true;
  if (Array.isArray(profile.roles)) {
    return profile.roles.some((r) => allowedRoles.includes(r));
  }
  return false;
}

export function generatePassCode(length = 6) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export async function appendEvent(type, actorUserId, subjectId, payload = {}) {
  const now = new Date().toISOString();
  const { error } = await supabaseAdmin.from('events').insert([
    {
      type,
      actor_user_id: actorUserId || null,
      subject_id: subjectId || null,
      payload,
      ts: now,
      created_at: now,
    },
  ]);
  if (error) {
    console.error('[appendEvent] failed:', error.message);
  }
}
