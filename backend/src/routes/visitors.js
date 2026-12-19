import express from 'express';
import supabaseAdmin from '../supabaseClient.js';
import notify from '../notify.js';
import { appendEvent, generatePassCode, getPrimaryRole, hasRole } from '../utils/helpers.js';

const router = express.Router();

const VALID_VISITOR_TYPES = ['guest', 'delivery', 'cab', 'service', 'contractor', 'other'];

function normalizeDigits(phone) {
  return String(phone || '').replace(/\D/g, '');
}

async function checkWatchlist({ name, phone, vehicle_no, host_household_id }) {
  const { data: entries } = await supabaseAdmin
    .from('watchlist')
    .select('*')
    .eq('is_active', true);

  if (!entries || entries.length === 0) return null;

  const cleanPhone = normalizeDigits(phone);
  const cleanVehicle = String(vehicle_no || '').trim().toUpperCase();
  const cleanName = String(name || '').trim().toLowerCase();

  for (const w of entries) {
    const applies =
      w.scope === 'community' ||
      (w.scope === 'household' && host_household_id && w.household_id === host_household_id);
    if (!applies) continue;

    const wPhone = normalizeDigits(w.phone);
    const wVehicle = String(w.vehicle_no || '').trim().toUpperCase();
    const wName = String(w.name || '').trim().toLowerCase();

    const phoneMatch = cleanPhone.length >= 6 && wPhone.length >= 6 && cleanPhone === wPhone;
    const vehicleMatch = cleanVehicle && wVehicle && cleanVehicle === wVehicle;
    const nameMatch = cleanName && wName && cleanName === wName;

    if (phoneMatch || vehicleMatch || nameMatch) {
      return w;
    }
  }
  return null;
}

async function enrichVisitors(visitors) {
  if (!visitors || visitors.length === 0) return [];

  const householdIds = [...new Set(visitors.map((v) => v.host_household_id).filter(Boolean))];
  const userIds = [
    ...new Set(
      visitors
        .flatMap((v) => [v.created_by, v.approved_by, v.denied_by, v.checked_in_by, v.checked_out_by])
        .filter(Boolean)
    ),
  ];

  const [hhRes, usersRes] = await Promise.all([
    householdIds.length
      ? supabaseAdmin.from('households').select('id, name, flat_no, block, intercom_ext').in('id', householdIds)
      : Promise.resolve({ data: [] }),
    userIds.length
      ? supabaseAdmin.from('users').select('id, display_name, role').in('id', userIds)
      : Promise.resolve({ data: [] }),
  ]);

  const hhMap = Object.fromEntries((hhRes.data || []).map((h) => [h.id, h]));
  const userMap = Object.fromEntries((usersRes.data || []).map((u) => [u.id, u]));

  return visitors.map((v) => ({
    ...v,
    host_household: hhMap[v.host_household_id] || null,
    created_by_name: userMap[v.created_by]?.display_name || null,
    approved_by_name: userMap[v.approved_by]?.display_name || null,
    checked_in_by_name: userMap[v.checked_in_by]?.display_name || null,
    checked_out_by_name: userMap[v.checked_out_by]?.display_name || null,
  }));
}

// GET all visitors - filtered by role
router.get('/', async (req, res) => {
  try {
    const { profile } = req;
    if (!profile) return res.status(401).json({ error: 'Not authenticated' });

    const role = getPrimaryRole(profile);
    const householdId = profile.household_id;

    let query = supabaseAdmin.from('visitors').select('*');

    if (role === 'resident') {
      if (!householdId) {
        return res.status(403).json({ error: 'Resident has no associated household' });
      }
      query = query.eq('host_household_id', householdId);
    }

    if (req.query.status && req.query.status !== 'all') {
      query = query.eq('status', req.query.status);
    }
    if (req.query.visitor_type && req.query.visitor_type !== 'all') {
      query = query.eq('visitor_type', req.query.visitor_type);
    }

    const limit = Math.min(parseInt(req.query.limit || '200', 10) || 200, 500);
    const { data, error } = await query.order('created_at', { ascending: false }).limit(limit);

    if (error) throw error;
    const enriched = await enrichVisitors(data || []);
    res.json({ visitors: enriched });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/visitors/verify-code/:code - Guard/Admin lookup by 6-char gate pass code
router.get('/verify-code/:code', async (req, res) => {
  try {
    const { profile } = req;
    if (!hasRole(profile, 'guard', 'admin')) {
      return res.status(403).json({ error: 'Only guards or admins can verify pass codes' });
    }

    const code = String(req.params.code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ error: 'Pass code required' });

    const { data: visitors, error: vErr } = await supabaseAdmin
      .from('visitors')
      .select('*')
      .ilike('pass_code', code)
      .order('created_at', { ascending: false })
      .limit(1);

    if (vErr) throw vErr;

    if (visitors && visitors.length > 0) {
      const [enriched] = await enrichVisitors(visitors);
      const watchlistMatch = await checkWatchlist(enriched);
      return res.json({
        matchType: 'visitor',
        visitor: enriched,
        watchlistMatch,
      });
    }

    const { data: frequent, error: fErr } = await supabaseAdmin
      .from('frequent_visitors')
      .select('*')
      .ilike('pass_code', code)
      .eq('is_active', true)
      .limit(1);

    if (fErr) throw fErr;

    if (frequent && frequent.length > 0) {
      const fv = frequent[0];
      const { data: hh } = await supabaseAdmin
        .from('households')
        .select('id, name, flat_no, block')
        .eq('id', fv.household_id)
        .maybeSingle();
      const watchlistMatch = await checkWatchlist({ ...fv, host_household_id: fv.household_id });
      return res.json({
        matchType: 'frequent_visitor',
        frequentVisitor: { ...fv, household: hh || null },
        watchlistMatch,
      });
    }

    return res.status(404).json({ error: `No active visitor or trusted pass found for code "${code}"` });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Create visitor (resident/admin pre-schedule or guard walk-in)
router.post('/create', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  const {
    name,
    phone,
    purpose,
    visitor_type,
    company,
    vehicle_no,
    guest_count,
    scheduled_from,
    scheduled_to,
    scheduled_time,
    notes,
    is_preapproved,
    host_household_id: reqHouseholdId,
    flat_no,
  } = req.body;

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Visitor name is required' });
  }

  const isGuard = hasRole(profile, 'guard');
  const isAdmin = hasRole(profile, 'admin');
  const isResident = hasRole(profile, 'resident');

  if (!isResident && !isAdmin && !isGuard) {
    return res.status(403).json({ error: 'Not permitted to create visitors' });
  }

  let targetHouseholdId = profile.household_id;
  if (isGuard || isAdmin) {
    if (reqHouseholdId) {
      targetHouseholdId = reqHouseholdId;
    } else if (flat_no) {
      const { data: hh } = await supabaseAdmin
        .from('households')
        .select('id')
        .ilike('flat_no', String(flat_no).trim())
        .maybeSingle();
      targetHouseholdId = hh?.id || null;
    }
  }

  if (!targetHouseholdId) {
    return res.status(400).json({ error: 'Target household is required' });
  }

  const watchlistMatch = await checkWatchlist({
    name,
    phone,
    vehicle_no,
    host_household_id: targetHouseholdId,
  });

  if (watchlistMatch?.severity === 'block') {
    await appendEvent('watchlist_blocked', profile.id, watchlistMatch.id, {
      visitorName: name,
      reason: watchlistMatch.reason,
    });
    return res.status(403).json({
      error: `Security Block: ${watchlistMatch.name} is blocked (${watchlistMatch.reason})`,
      watchlistMatch,
    });
  }

  const vType = VALID_VISITOR_TYPES.includes(visitor_type) ? visitor_type : 'guest';
  const count = Math.min(Math.max(parseInt(guest_count || '1', 10) || 1, 1), 50);
  const startIso = scheduled_from || scheduled_time || null;
  const endIso = scheduled_to || null;
  const nowIso = new Date().toISOString();

  const shouldPreapprove = Boolean(is_preapproved) && (isResident || isAdmin) && !isGuard;

  const insertPayload = {
    name: String(name).trim(),
    phone: phone ? String(phone).trim() : null,
    purpose: purpose ? String(purpose).trim() : null,
    visitor_type: vType,
    company: company ? String(company).trim() : null,
    vehicle_no: vehicle_no ? String(vehicle_no).trim().toUpperCase() : null,
    guest_count: count,
    pass_code: generatePassCode(),
    host_household_id: targetHouseholdId,
    created_by: profile.id,
    status: shouldPreapprove ? 'approved' : 'pending',
    is_walkin: isGuard && !req.body.is_scheduled,
    is_preapproved: shouldPreapprove,
    approved_by: shouldPreapprove ? profile.id : null,
    approved_at: shouldPreapprove ? nowIso : null,
    scheduled_from: startIso ? new Date(startIso).toISOString() : null,
    scheduled_to: endIso ? new Date(endIso).toISOString() : null,
    notes: notes ? String(notes).trim() : null,
    created_at: nowIso,
  };

  const { data, error } = await supabaseAdmin
    .from('visitors')
    .insert([insertPayload])
    .select('*')
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });

  await appendEvent('create', profile.id, data.id, {
    visitor: data,
    is_walkin: insertPayload.is_walkin,
    is_preapproved: shouldPreapprove,
  });

  try {
    const title = insertPayload.is_walkin
      ? 'Walk-in visitor at gate'
      : shouldPreapprove
      ? 'Pre-approved visitor pass created'
      : 'New visitor pending approval';
    const body = `${data.name} (${vType}) — Pass ${data.pass_code}`;
    await notify.sendFcmToTopic(`household_${targetHouseholdId}`, title, body, {
      visitorId: data.id,
      status: data.status,
    });
    await notify.sendFcmToTopic('guards', title, body, { visitorId: data.id, status: data.status });
  } catch (err) {
    console.error('notify error', err);
  }

  const [enriched] = await enrichVisitors([data]);
  res.json({ visitor: enriched, watchlistWarning: watchlistMatch || null });
});

// PATCH /api/visitors/:id - Edit/reschedule pending or approved visitor
router.patch('/:id', async (req, res) => {
  const { profile } = req;
  const { id } = req.params;

  const { data: v } = await supabaseAdmin.from('visitors').select('*').eq('id', id).maybeSingle();
  if (!v) return res.status(404).json({ error: 'Visitor not found' });

  const isAdmin = hasRole(profile, 'admin');
  const isGuard = hasRole(profile, 'guard');
  const isHost = profile?.household_id === v.host_household_id;

  if (!isAdmin && !isHost && !isGuard) {
    return res.status(403).json({ error: 'Not allowed to edit this visitor' });
  }

  if (!['pending', 'approved', 'checked_in'].includes(v.status)) {
    return res.status(400).json({ error: 'Cannot edit a completed, denied, or cancelled visitor' });
  }

  const updates = {};
  if (isHost || isAdmin) {
    if (req.body.name !== undefined && String(req.body.name).trim()) {
      updates.name = String(req.body.name).trim();
    }
    if (req.body.phone !== undefined) updates.phone = req.body.phone ? String(req.body.phone).trim() : null;
    if (req.body.purpose !== undefined) updates.purpose = req.body.purpose ? String(req.body.purpose).trim() : null;
    if (req.body.visitor_type !== undefined && VALID_VISITOR_TYPES.includes(req.body.visitor_type)) {
      updates.visitor_type = req.body.visitor_type;
    }
    if (req.body.company !== undefined) updates.company = req.body.company ? String(req.body.company).trim() : null;
    if (req.body.guest_count !== undefined) {
      updates.guest_count = Math.min(Math.max(parseInt(req.body.guest_count, 10) || 1, 1), 50);
    }
    if (req.body.scheduled_from !== undefined) {
      updates.scheduled_from = req.body.scheduled_from ? new Date(req.body.scheduled_from).toISOString() : null;
    }
    if (req.body.scheduled_to !== undefined) {
      updates.scheduled_to = req.body.scheduled_to ? new Date(req.body.scheduled_to).toISOString() : null;
    }
  }

  // Guards can update vehicle_no & gate notes alongside hosts/admins
  if (req.body.vehicle_no !== undefined) {
    updates.vehicle_no = req.body.vehicle_no ? String(req.body.vehicle_no).trim().toUpperCase() : null;
  }
  if (req.body.notes !== undefined) {
    updates.notes = req.body.notes ? String(req.body.notes).trim() : null;
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No updatable fields provided' });
  }

  const { data, error } = await supabaseAdmin
    .from('visitors')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();

  if (error) return res.status(500).json({ error: error.message });

  await appendEvent('update', profile.id, id, {
    updatedFields: Object.keys(updates),
    visitor: { name: data.name },
  });

  const [enriched] = await enrichVisitors([data]);
  res.json({ visitor: enriched });
});

// Approve visitor
router.post('/approve', async (req, res) => {
  const { visitorId } = req.body;
  const { profile } = req;

  if (!visitorId) return res.status(400).json({ error: 'visitorId is required' });

  const { data: v, error: vErr } = await supabaseAdmin
    .from('visitors')
    .select('*')
    .eq('id', visitorId)
    .maybeSingle();

  if (vErr || !v) return res.status(404).json({ error: 'Visitor not found' });

  const allowed =
    hasRole(profile, 'admin', 'guard') || profile.household_id === v.host_household_id;

  if (!allowed) return res.status(403).json({ error: 'Not allowed to approve' });
  if (v.status !== 'pending') {
    return res.status(400).json({ error: 'Invalid state — visitor must be pending' });
  }

  const { data, error } = await supabaseAdmin
    .from('visitors')
    .update({
      status: 'approved',
      approved_by: profile.id,
      approved_at: new Date().toISOString(),
    })
    .eq('id', visitorId)
    .select('*')
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });

  await appendEvent('approval', profile.id, visitorId, {
    prevStatus: v.status,
    newStatus: 'approved',
    visitor: { name: data.name, pass_code: data.pass_code },
  });

  try {
    const title = 'Visitor approved';
    const body = `${data.name || 'Visitor'} was approved`;
    await notify.sendFcmToTopic(`household_${v.host_household_id}`, title, body, { visitorId });
    await notify.sendFcmToTopic('guards', title, body, { visitorId });
  } catch (err) {
    console.error('notify error', err);
  }

  const [enriched] = await enrichVisitors([data]);
  res.json({ visitor: enriched });
});

// Deny visitor
router.post('/deny', async (req, res) => {
  const { visitorId, reason } = req.body;
  const { profile } = req;

  if (!visitorId) return res.status(400).json({ error: 'visitorId is required' });

  const { data: v } = await supabaseAdmin
    .from('visitors')
    .select('*')
    .eq('id', visitorId)
    .maybeSingle();

  if (!v) return res.status(404).json({ error: 'Visitor not found' });

  const allowed =
    hasRole(profile, 'admin', 'guard') || profile.household_id === v.host_household_id;

  if (!allowed) return res.status(403).json({ error: 'Not allowed to deny' });
  if (v.status !== 'pending') {
    return res.status(400).json({ error: 'Invalid state — visitor must be pending' });
  }

  const cleanReason = reason ? String(reason).trim() : null;

  const { data, error } = await supabaseAdmin
    .from('visitors')
    .update({
      status: 'denied',
      denied_by: profile.id,
      denied_at: new Date().toISOString(),
      denied_reason: cleanReason,
    })
    .eq('id', visitorId)
    .select('*')
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });

  await appendEvent('deny', profile.id, visitorId, {
    reason: cleanReason,
    visitor: { name: v.name },
  });

  try {
    const title = 'Visitor denied';
    const body = `${v.name || 'Visitor'} was denied`;
    await notify.sendFcmToTopic(`household_${v.host_household_id}`, title, body, { visitorId });
    await notify.sendFcmToTopic('guards', title, body, { visitorId });
  } catch (err) {
    console.error('notify error', err);
  }

  const [enriched] = await enrichVisitors([data]);
  res.json({ visitor: enriched });
});

// Check-in visitor (Guard or Admin)
router.post('/checkin', async (req, res) => {
  const { visitorId, vehicle_no, notes, overrideBlock } = req.body;
  const { profile } = req;

  if (!hasRole(profile, 'guard', 'admin')) {
    return res.status(403).json({ error: 'Only guards or admins can check-in visitors' });
  }

  const { data: v } = await supabaseAdmin
    .from('visitors')
    .select('*')
    .eq('id', visitorId)
    .maybeSingle();

  if (!v) return res.status(404).json({ error: 'Visitor not found' });
  if (v.status !== 'approved') {
    return res.status(400).json({ error: 'Can only check-in approved visitors' });
  }

  const watchlistMatch = await checkWatchlist({
    name: v.name,
    phone: v.phone,
    vehicle_no: vehicle_no || v.vehicle_no,
    host_household_id: v.host_household_id,
  });

  if (watchlistMatch?.severity === 'block' && !(overrideBlock && hasRole(profile, 'admin'))) {
    await appendEvent('watchlist_blocked', profile.id, v.id, {
      visitorName: v.name,
      reason: watchlistMatch.reason,
    });
    return res.status(403).json({
      error: `Security Block: ${watchlistMatch.name} is blocked (${watchlistMatch.reason})`,
      watchlistMatch,
    });
  }

  const updateFields = {
    status: 'checked_in',
    checked_in_by: profile.id,
    checked_in_at: new Date().toISOString(),
  };
  if (vehicle_no) updateFields.vehicle_no = String(vehicle_no).trim().toUpperCase();
  if (notes) updateFields.notes = String(notes).trim();

  const { data, error } = await supabaseAdmin
    .from('visitors')
    .update(updateFields)
    .eq('id', visitorId)
    .select('*')
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });

  await appendEvent('checkin', profile.id, visitorId, {
    visitor: { name: data.name, pass_code: data.pass_code },
  });

  try {
    const title = 'Visitor checked in';
    const body = `${data.name || 'Visitor'} has entered the premises`;
    await notify.sendFcmToTopic(`household_${v.host_household_id}`, title, body, { visitorId });
    await notify.sendFcmToTopic('guards', title, body, { visitorId });
  } catch (err) {
    console.error('notify error', err);
  }

  const [enriched] = await enrichVisitors([data]);
  res.json({ visitor: enriched, watchlistWarning: watchlistMatch || null });
});

// Check-out visitor (Guard or Admin)
router.post('/checkout', async (req, res) => {
  const { visitorId } = req.body;
  const { profile } = req;

  if (!hasRole(profile, 'guard', 'admin')) {
    return res.status(403).json({ error: 'Only guards or admins can check-out visitors' });
  }

  const { data: v } = await supabaseAdmin
    .from('visitors')
    .select('*')
    .eq('id', visitorId)
    .maybeSingle();

  if (!v) return res.status(404).json({ error: 'Visitor not found' });
  if (v.status !== 'checked_in') {
    return res.status(400).json({ error: 'Can only check-out checked-in visitors' });
  }

  const { data, error } = await supabaseAdmin
    .from('visitors')
    .update({
      status: 'checked_out',
      checked_out_by: profile.id,
      checked_out_at: new Date().toISOString(),
    })
    .eq('id', visitorId)
    .select('*')
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });

  await appendEvent('checkout', profile.id, visitorId, {
    visitor: { name: data.name },
  });

  try {
    const title = 'Visitor checked out';
    const body = `${data.name || 'Visitor'} has exited the premises`;
    await notify.sendFcmToTopic(`household_${v.host_household_id}`, title, body, { visitorId });
    await notify.sendFcmToTopic('guards', title, body, { visitorId });
  } catch (err) {
    console.error('notify error', err);
  }

  const [enriched] = await enrichVisitors([data]);
  res.json({ visitor: enriched });
});

// Cancel an approved/pending visitor pass (resident host or admin)
router.post('/cancel', async (req, res) => {
  const { visitorId } = req.body;
  const { profile } = req;
  if (!visitorId) return res.status(400).json({ error: 'visitorId required' });

  const { data: v } = await supabaseAdmin
    .from('visitors')
    .select('*')
    .eq('id', visitorId)
    .maybeSingle();

  if (!v) return res.status(404).json({ error: 'Visitor not found' });

  const isAdmin = hasRole(profile, 'admin');
  const isHostResident = profile.household_id === v.host_household_id;
  if (!isAdmin && !isHostResident) {
    return res.status(403).json({ error: 'Not allowed to cancel this pass' });
  }

  if (!['pending', 'approved'].includes(v.status)) {
    return res.status(400).json({ error: 'Only pending or approved passes can be cancelled' });
  }

  const { data, error } = await supabaseAdmin
    .from('visitors')
    .update({ status: 'cancelled' })
    .eq('id', visitorId)
    .select('*')
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });

  await appendEvent('cancel', profile.id, visitorId, {
    prevStatus: v.status,
    visitor: { name: v.name },
  });

  const [enriched] = await enrichVisitors([data]);
  res.json({ visitor: enriched });
});

// Delete visitor
router.post('/delete', async (req, res) => {
  const { visitorId } = req.body;
  const { profile } = req;

  if (!visitorId) return res.status(400).json({ error: 'visitorId required' });

  const { data: v, error: vErr } = await supabaseAdmin
    .from('visitors')
    .select('*')
    .eq('id', visitorId)
    .maybeSingle();

  if (vErr || !v) return res.status(404).json({ error: 'Visitor not found' });

  const isAdmin = hasRole(profile, 'admin');
  const isHostResident = profile.household_id === v.host_household_id;

  const deletableStatuses = ['pending', 'denied', 'cancelled', 'expired'];
  if (isAdmin) {
    if (!deletableStatuses.includes(v.status)) {
      return res.status(400).json({ error: 'Only pending, denied, or cancelled visitors can be deleted' });
    }
  } else if (isHostResident) {
    if (!deletableStatuses.includes(v.status)) {
      return res.status(403).json({ error: 'Residents may delete only pending, denied, or cancelled visitors' });
    }
  } else {
    return res.status(403).json({ error: 'Not allowed to delete this visitor' });
  }

  const { error: delErr } = await supabaseAdmin.from('visitors').delete().eq('id', visitorId);
  if (delErr) return res.status(500).json({ error: delErr.message });

  await appendEvent('delete', profile.id, visitorId, {
    prevStatus: v.status,
    visitor: { name: v.name },
  });

  res.json({ ok: true });
});

export default router;
