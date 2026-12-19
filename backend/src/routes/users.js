import express from 'express';
import supabaseAdmin from '../supabaseClient.js';
import { appendEvent, hasRole } from '../utils/helpers.js';

const router = express.Router();

// GET /api/users/profile - return authenticated user's profile with household
router.get('/profile', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  let household = null;
  if (profile.household_id) {
    const { data: hh } = await supabaseAdmin
      .from('households')
      .select('*')
      .eq('id', profile.household_id)
      .maybeSingle();
    household = hh || null;
  }

  return res.json({ user: { ...profile, household } });
});

// PATCH /api/users/profile - update own profile (and household details for resident)
router.patch('/profile', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  const { display_name, phone, flat_no, block, household_name, intercom_ext } = req.body;

  try {
    const userUpdates = {};
    if (display_name !== undefined && String(display_name).trim()) {
      userUpdates.display_name = String(display_name).trim();
    }
    if (phone !== undefined) {
      userUpdates.phone = phone ? String(phone).trim() : null;
    }

    let household = null;
    if (
      hasRole(profile, 'resident') &&
      (flat_no !== undefined || block !== undefined || household_name !== undefined || intercom_ext !== undefined)
    ) {
      if (profile.household_id) {
        const hhUpdates = {};
        if (household_name !== undefined && String(household_name).trim()) {
          hhUpdates.name = String(household_name).trim();
        }
        if (flat_no !== undefined) hhUpdates.flat_no = flat_no ? String(flat_no).trim() : null;
        if (block !== undefined) hhUpdates.block = block ? String(block).trim() : null;
        if (intercom_ext !== undefined) hhUpdates.intercom_ext = intercom_ext ? String(intercom_ext).trim() : null;

        if (Object.keys(hhUpdates).length > 0) {
          const { data: hhData, error: hhErr } = await supabaseAdmin
            .from('households')
            .update(hhUpdates)
            .eq('id', profile.household_id)
            .select('*')
            .maybeSingle();
          if (hhErr) return res.status(500).json({ error: hhErr.message });
          household = hhData;
        }
      } else if (flat_no || household_name) {
        const { data: hhData, error: hhErr } = await supabaseAdmin
          .from('households')
          .insert([
            {
              name: household_name || `${userUpdates.display_name || profile.display_name}'s Household`,
              flat_no: flat_no || null,
              block: block || null,
              intercom_ext: intercom_ext || null,
            },
          ])
          .select('*')
          .single();
        if (hhErr) return res.status(500).json({ error: hhErr.message });
        household = hhData;
        userUpdates.household_id = hhData.id;
      }
    }

    let updatedUser = profile;
    if (Object.keys(userUpdates).length > 0) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .update(userUpdates)
        .eq('id', profile.id)
        .select('*')
        .single();
      if (error) return res.status(500).json({ error: error.message });
      updatedUser = data;
    }

    if (!household && updatedUser.household_id) {
      const { data: hh } = await supabaseAdmin
        .from('households')
        .select('*')
        .eq('id', updatedUser.household_id)
        .maybeSingle();
      household = hh || null;
    }

    await appendEvent('profile_update', profile.id, profile.id, { updatedFields: Object.keys(userUpdates) });
    return res.json({ user: { ...updatedUser, household } });
  } catch (err) {
    console.error('update profile error', err);
    return res.status(500).json({ error: 'Failed to update profile' });
  }
});

// GET /api/users - Admin list of all users with households
router.get('/', async (req, res) => {
  const { profile } = req;
  if (!hasRole(profile, 'admin')) {
    return res.status(403).json({ error: 'Only admins can view community users' });
  }

  try {
    const { data: users, error } = await supabaseAdmin
      .from('users')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) return res.status(500).json({ error: error.message });

    const hhIds = [...new Set((users || []).map((u) => u.household_id).filter(Boolean))];
    let hhMap = {};
    if (hhIds.length) {
      const { data: households } = await supabaseAdmin
        .from('households')
        .select('id, name, flat_no, block')
        .in('id', hhIds);
      hhMap = Object.fromEntries((households || []).map((h) => [h.id, h]));
    }

    const enriched = (users || []).map((u) => ({
      ...u,
      household: hhMap[u.household_id] || null,
    }));

    return res.json({ users: enriched });
  } catch (err) {
    console.error('list users error', err);
    return res.status(500).json({ error: 'Failed to list users' });
  }
});

// PATCH /api/users/:id - Admin updates user's role, household, or active state
router.patch('/:id', async (req, res) => {
  const { profile } = req;
  if (!hasRole(profile, 'admin')) {
    return res.status(403).json({ error: 'Only admins can update user roles or access' });
  }

  const targetId = req.params.id;
  const { role, household_id, is_active } = req.body;

  if (targetId === profile.id && is_active === false) {
    return res.status(400).json({ error: 'You cannot deactivate your own admin account' });
  }

  const updates = {};
  if (role !== undefined) {
    if (!['resident', 'guard', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }
    updates.role = role;
    updates.roles = [role];
  }
  if (household_id !== undefined) {
    updates.household_id = household_id || null;
  }
  if (is_active !== undefined) {
    updates.is_active = Boolean(is_active);
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No valid fields to update' });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('users')
      .update(updates)
      .eq('id', targetId)
      .select('*')
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });
    if (!data) return res.status(404).json({ error: 'User not found' });

    await appendEvent('user_admin_update', profile.id, targetId, updates);
    return res.json({ user: data });
  } catch (err) {
    console.error('admin user update error', err);
    return res.status(500).json({ error: 'Failed to update user' });
  }
});

// Delete own account (authenticated)
router.post('/delete', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(403).json({ error: 'Not authenticated' });

  try {
    await appendEvent('account_delete_requested', profile.id, profile.id, {
      email: profile.email,
    });

    const { error } = await supabaseAdmin.auth.admin.deleteUser(profile.id);
    if (error) return res.status(500).json({ error: error.message });

    return res.json({ ok: true });
  } catch (err) {
    console.error('delete user error', err);
    return res.status(500).json({ error: 'Failed to delete account' });
  }
});

// Promote a user to admin (only callable by existing admins)
router.post('/promote', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(403).json({ error: 'Not authenticated' });
  if (!hasRole(profile, 'admin')) return res.status(403).json({ error: 'Only admins can promote users' });

  const { userId, email } = req.body;
  if (!userId && !email) return res.status(400).json({ error: 'userId or email required' });

  try {
    let targetQuery = supabaseAdmin.from('users').select('*');
    if (userId) targetQuery = targetQuery.eq('id', userId);
    if (email) targetQuery = targetQuery.eq('email', email);

    let { data: existing } = await targetQuery.maybeSingle();

    if (!existing && email) {
      const { data: allUsers } = await supabaseAdmin.auth.admin.listUsers();
      const found = (allUsers?.users || []).find((u) => u.email === email);
      if (found) {
        const displayName = found.user_metadata?.name || found.email;
        const { data: inserted, error: insErr } = await supabaseAdmin
          .from('users')
          .insert([
            {
              id: found.id,
              display_name: displayName,
              email: found.email,
              phone: found.user_metadata?.phone || null,
              household_id: null,
              role: 'admin',
              roles: ['admin'],
            },
          ])
          .select('*')
          .maybeSingle();
        if (insErr) throw insErr;
        existing = inserted;
      }
    }

    if (!existing) return res.status(404).json({ error: 'Target user not found' });

    const { data, error } = await supabaseAdmin
      .from('users')
      .update({ role: 'admin', roles: ['admin'] })
      .eq('id', existing.id)
      .select('*')
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });

    await appendEvent('promote', profile.id, existing.id, { newRole: 'admin' });
    return res.json({ user: data });
  } catch (err) {
    console.error('promote error', err);
    return res.status(500).json({ error: 'Failed to promote user' });
  }
});

export default router;
