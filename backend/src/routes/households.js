import express from 'express';
import supabaseAdmin from '../supabaseClient.js';
import { appendEvent, generatePassCode, hasRole } from '../utils/helpers.js';

const router = express.Router();

// GET /api/households
router.get('/', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  try {
    let query = supabaseAdmin.from('households').select('*').order('flat_no', { ascending: true });
    if (!hasRole(profile, 'guard', 'admin')) {
      if (!profile.household_id) return res.json({ households: [] });
      query = query.eq('id', profile.household_id);
    }

    const { data: households, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    const residentCounts = {};
    const directoryCounts = {};

    if (households?.length) {
      const hhIds = households.map((h) => h.id);
      const [usersRes, dirRes] = await Promise.all([
        supabaseAdmin.from('users').select('id, household_id').in('household_id', hhIds),
        supabaseAdmin.from('household_members').select('id, household_id').in('household_id', hhIds),
      ]);

      for (const u of usersRes.data || []) {
        if (u.household_id) residentCounts[u.household_id] = (residentCounts[u.household_id] || 0) + 1;
      }
      for (const m of dirRes.data || []) {
        if (m.household_id) directoryCounts[m.household_id] = (directoryCounts[m.household_id] || 0) + 1;
      }
    }

    return res.json({
      households: (households || []).map((h) => {
        const regCount = residentCounts[h.id] || 0;
        const dirCount = directoryCounts[h.id] || 0;
        return {
          ...h,
          resident_count: regCount,
          directory_member_count: dirCount,
          total_members: regCount + dirCount,
        };
      }),
    });
  } catch (err) {
    console.error('households list error', err);
    return res.status(500).json({ error: 'Failed to fetch households' });
  }
});

// GET /api/households/mine/members - Registered accounts + directory members in caller's household
router.get('/mine/members', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });
  if (!profile.household_id) return res.json({ members: [], directoryMembers: [] });

  try {
    const [usersRes, dirRes] = await Promise.all([
      supabaseAdmin
        .from('users')
        .select('id, display_name, email, phone, role, created_at')
        .eq('household_id', profile.household_id)
        .order('created_at', { ascending: true }),
      supabaseAdmin
        .from('household_members')
        .select('*')
        .eq('household_id', profile.household_id)
        .order('created_at', { ascending: true }),
    ]);

    if (usersRes.error) return res.status(500).json({ error: usersRes.error.message });
    if (dirRes.error) return res.status(500).json({ error: dirRes.error.message });

    return res.json({
      members: usersRes.data || [],
      directoryMembers: dirRes.data || [],
    });
  } catch (err) {
    console.error('household members error', err);
    return res.status(500).json({ error: 'Failed to load household members' });
  }
});

// POST /api/households/members - Add a member record (no login profile required)
router.post('/members', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  const isAdmin = hasRole(profile, 'admin');
  const targetHouseholdId = isAdmin && req.body.household_id ? req.body.household_id : profile.household_id;

  if (!targetHouseholdId) {
    return res.status(400).json({ error: 'Household is required to add a member' });
  }

  const { full_name, relation, phone, email, notes } = req.body;
  if (!full_name || !String(full_name).trim()) {
    return res.status(400).json({ error: 'Member full name is required' });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('household_members')
      .insert([
        {
          household_id: targetHouseholdId,
          full_name: String(full_name).trim(),
          relation: relation ? String(relation).trim() : 'Family',
          phone: phone ? String(phone).trim() : null,
          email: email ? String(email).trim() : null,
          notes: notes ? String(notes).trim() : null,
          added_by: profile.id,
        },
      ])
      .select('*')
      .single();

    if (error) return res.status(500).json({ error: error.message });

    await appendEvent('household_member_added', profile.id, data.id, {
      household_id: targetHouseholdId,
      full_name: data.full_name,
      relation: data.relation,
    });

    return res.json({ member: data });
  } catch (err) {
    console.error('add household member error', err);
    return res.status(500).json({ error: 'Failed to add household member' });
  }
});

// PATCH /api/households/members/:memberId - Edit directory member
router.patch('/members/:memberId', async (req, res) => {
  const { profile } = req;
  const { memberId } = req.params;

  const { data: existing } = await supabaseAdmin
    .from('household_members')
    .select('*')
    .eq('id', memberId)
    .maybeSingle();

  if (!existing) return res.status(404).json({ error: 'Household member not found' });

  const allowed = hasRole(profile, 'admin') || profile?.household_id === existing.household_id;
  if (!allowed) return res.status(403).json({ error: 'Not allowed to edit this member' });

  const updates = {};
  if (req.body.full_name !== undefined && String(req.body.full_name).trim()) {
    updates.full_name = String(req.body.full_name).trim();
  }
  for (const field of ['relation', 'phone', 'email', 'notes']) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field] ? String(req.body[field]).trim() : null;
    }
  }

  const { data, error } = await supabaseAdmin
    .from('household_members')
    .update(updates)
    .eq('id', memberId)
    .select('*')
    .single();

  if (error) return res.status(500).json({ error: error.message });
  return res.json({ member: data });
});

// DELETE /api/households/members/:memberId - Remove directory member
router.delete('/members/:memberId', async (req, res) => {
  const { profile } = req;
  const { memberId } = req.params;

  const { data: existing } = await supabaseAdmin
    .from('household_members')
    .select('*')
    .eq('id', memberId)
    .maybeSingle();

  if (!existing) return res.status(404).json({ error: 'Household member not found' });

  const allowed = hasRole(profile, 'admin') || profile?.household_id === existing.household_id;
  if (!allowed) return res.status(403).json({ error: 'Not allowed to remove this member' });

  const { error } = await supabaseAdmin.from('household_members').delete().eq('id', memberId);
  if (error) return res.status(500).json({ error: error.message });

  await appendEvent('household_member_removed', profile.id, memberId, {
    household_id: existing.household_id,
    full_name: existing.full_name,
  });
  return res.json({ ok: true });
});

// POST /api/households/join - Resident joins an existing household via 6-char join_code
router.post('/join', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  const joinCode = String(req.body?.join_code || '').trim().toUpperCase();
  if (!joinCode) return res.status(400).json({ error: 'Household invite code is required' });

  try {
    const { data: hh, error: hhErr } = await supabaseAdmin
      .from('households')
      .select('*')
      .ilike('join_code', joinCode)
      .maybeSingle();

    if (hhErr) return res.status(500).json({ error: hhErr.message });
    if (!hh) return res.status(404).json({ error: `No household found for invite code "${joinCode}"` });

    const { error: uErr } = await supabaseAdmin
      .from('users')
      .update({ household_id: hh.id })
      .eq('id', profile.id);

    if (uErr) return res.status(500).json({ error: uErr.message });

    await appendEvent('household_joined', profile.id, hh.id, { flat_no: hh.flat_no, name: hh.name });
    return res.json({ household: hh });
  } catch (err) {
    console.error('household join error', err);
    return res.status(500).json({ error: 'Failed to join household' });
  }
});

// GET /api/households/:id/members - Admin/Guard/Host views members of a specific household
router.get('/:id/members', async (req, res) => {
  const { profile } = req;
  const targetId = req.params.id;
  const allowed = hasRole(profile, 'guard', 'admin') || profile?.household_id === targetId;
  if (!allowed) return res.status(403).json({ error: 'Not allowed to view this household' });

  try {
    const [usersRes, dirRes] = await Promise.all([
      supabaseAdmin
        .from('users')
        .select('id, display_name, email, phone, role, created_at')
        .eq('household_id', targetId)
        .order('created_at', { ascending: true }),
      supabaseAdmin
        .from('household_members')
        .select('*')
        .eq('household_id', targetId)
        .order('created_at', { ascending: true }),
    ]);

    if (usersRes.error) return res.status(500).json({ error: usersRes.error.message });
    if (dirRes.error) return res.status(500).json({ error: dirRes.error.message });

    return res.json({
      members: usersRes.data || [],
      directoryMembers: dirRes.data || [],
    });
  } catch (err) {
    console.error('household specific members error', err);
    return res.status(500).json({ error: 'Failed to load members' });
  }
});

// POST /api/households - Admin creates a household
router.post('/', async (req, res) => {
  const { profile } = req;
  if (!hasRole(profile, 'admin')) {
    return res.status(403).json({ error: 'Only admins can create households' });
  }

  const { name, flat_no, block, intercom_ext } = req.body;
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Household name is required' });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('households')
      .insert([
        {
          name: String(name).trim(),
          flat_no: flat_no ? String(flat_no).trim() : null,
          block: block ? String(block).trim() : null,
          intercom_ext: intercom_ext ? String(intercom_ext).trim() : null,
          join_code: generatePassCode(),
        },
      ])
      .select('*')
      .single();

    if (error) return res.status(500).json({ error: error.message });
    await appendEvent('household_created', profile.id, data.id, { name: data.name, flat_no: data.flat_no });
    return res.json({ household: data });
  } catch (err) {
    console.error('household create error', err);
    return res.status(500).json({ error: 'Failed to create household' });
  }
});

// PATCH /api/households/:id - Admin or own resident edits household
router.patch('/:id', async (req, res) => {
  const { profile } = req;
  const targetId = req.params.id;
  const isAdmin = hasRole(profile, 'admin');
  const isOwn = profile?.household_id === targetId;

  if (!isAdmin && !isOwn) {
    return res.status(403).json({ error: 'Not allowed to update this household' });
  }

  const { name, flat_no, block, intercom_ext, regenerate_code } = req.body;
  const updates = {};
  if (name !== undefined && String(name).trim()) updates.name = String(name).trim();
  if (flat_no !== undefined) updates.flat_no = flat_no ? String(flat_no).trim() : null;
  if (block !== undefined) updates.block = block ? String(block).trim() : null;
  if (intercom_ext !== undefined) updates.intercom_ext = intercom_ext ? String(intercom_ext).trim() : null;
  if (regenerate_code) updates.join_code = generatePassCode();

  try {
    const { data, error } = await supabaseAdmin
      .from('households')
      .update(updates)
      .eq('id', targetId)
      .select('*')
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });
    if (!data) return res.status(404).json({ error: 'Household not found' });
    return res.json({ household: data });
  } catch (err) {
    console.error('household update error', err);
    return res.status(500).json({ error: 'Failed to update household' });
  }
});

export default router;
