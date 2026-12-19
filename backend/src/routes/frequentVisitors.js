import express from 'express';
import supabaseAdmin from '../supabaseClient.js';
import notify from '../notify.js';
import { appendEvent, generatePassCode, hasRole } from '../utils/helpers.js';

const router = express.Router();

// GET /api/frequent-visitors
router.get('/', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  try {
    let query = supabaseAdmin.from('frequent_visitors').select('*').order('created_at', { ascending: false });

    if (!hasRole(profile, 'guard', 'admin')) {
      if (!profile.household_id) return res.json({ frequentVisitors: [] });
      query = query.eq('household_id', profile.household_id);
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    const hhIds = [...new Set((data || []).map((d) => d.household_id).filter(Boolean))];
    let hhMap = {};
    if (hhIds.length) {
      const { data: households } = await supabaseAdmin
        .from('households')
        .select('id, name, flat_no, block')
        .in('id', hhIds);
      hhMap = Object.fromEntries((households || []).map((h) => [h.id, h]));
    }

    return res.json({
      frequentVisitors: (data || []).map((fv) => ({
        ...fv,
        household: hhMap[fv.household_id] || null,
      })),
    });
  } catch (err) {
    console.error('frequent visitors list error', err);
    return res.status(500).json({ error: 'Failed to load trusted passes' });
  }
});

// POST /api/frequent-visitors
router.post('/', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  const isAdmin = hasRole(profile, 'admin');
  const householdId = isAdmin && req.body.household_id ? req.body.household_id : profile.household_id;
  if (!householdId) {
    return res.status(400).json({ error: 'Household is required to create a trusted pass' });
  }

  const { name, phone, visitor_type, purpose, company, vehicle_no, auto_approve, valid_until, notes } = req.body;
  if (!name || !String(name).trim() || !purpose || !String(purpose).trim()) {
    return res.status(400).json({ error: 'Name and purpose are required' });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('frequent_visitors')
      .insert([
        {
          household_id: householdId,
          created_by: profile.id,
          name: String(name).trim(),
          phone: phone ? String(phone).trim() : null,
          visitor_type: ['guest', 'delivery', 'cab', 'service', 'contractor', 'other'].includes(visitor_type)
            ? visitor_type
            : 'service',
          purpose: String(purpose).trim(),
          company: company ? String(company).trim() : null,
          vehicle_no: vehicle_no ? String(vehicle_no).trim().toUpperCase() : null,
          pass_code: generatePassCode(),
          is_active: true,
          auto_approve: auto_approve !== undefined ? Boolean(auto_approve) : true,
          valid_until: valid_until ? new Date(valid_until).toISOString() : null,
          notes: notes ? String(notes).trim() : null,
        },
      ])
      .select('*')
      .single();

    if (error) return res.status(500).json({ error: error.message });

    await appendEvent('frequent_visitor_created', profile.id, data.id, {
      name: data.name,
      pass_code: data.pass_code,
    });

    return res.json({ frequentVisitor: data });
  } catch (err) {
    console.error('create frequent visitor error', err);
    return res.status(500).json({ error: 'Failed to create trusted pass' });
  }
});

// PATCH /api/frequent-visitors/:id
router.patch('/:id', async (req, res) => {
  const { profile } = req;
  const { id } = req.params;

  const { data: existing } = await supabaseAdmin
    .from('frequent_visitors')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!existing) return res.status(404).json({ error: 'Trusted pass not found' });

  const isAdmin = hasRole(profile, 'admin');
  const isHost = profile?.household_id === existing.household_id;
  if (!isAdmin && !isHost) {
    return res.status(403).json({ error: 'Not allowed to modify this trusted pass' });
  }

  const updates = {};
  for (const field of ['name', 'phone', 'visitor_type', 'purpose', 'company', 'vehicle_no', 'notes']) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field] ? String(req.body[field]).trim() : null;
    }
  }
  if (updates.vehicle_no) updates.vehicle_no = updates.vehicle_no.toUpperCase();
  if (req.body.is_active !== undefined) updates.is_active = Boolean(req.body.is_active);
  if (req.body.auto_approve !== undefined) updates.auto_approve = Boolean(req.body.auto_approve);

  const { data, error } = await supabaseAdmin
    .from('frequent_visitors')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();

  if (error) return res.status(500).json({ error: error.message });
  return res.json({ frequentVisitor: data });
});

// POST /api/frequent-visitors/:id/checkin - Create instant visitor pass / check-in from trusted pass
router.post('/:id/checkin', async (req, res) => {
  const { profile } = req;
  const { id } = req.params;
  const { checkInNow } = req.body || {};

  const { data: fv } = await supabaseAdmin
    .from('frequent_visitors')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!fv) return res.status(404).json({ error: 'Trusted pass not found' });
  if (!fv.is_active) return res.status(400).json({ error: 'This trusted pass is currently paused' });

  const isAdmin = hasRole(profile, 'admin');
  const isGuard = hasRole(profile, 'guard');
  const isHost = profile?.household_id === fv.household_id;

  if (!isAdmin && !isGuard && !isHost) {
    return res.status(403).json({ error: 'Not allowed' });
  }

  const nowIso = new Date().toISOString();
  const canDirectCheckIn = Boolean(checkInNow) && (isGuard || isAdmin) && fv.auto_approve;
  const status = canDirectCheckIn ? 'checked_in' : fv.auto_approve ? 'approved' : 'pending';

  const { data: visitor, error } = await supabaseAdmin
    .from('visitors')
    .insert([
      {
        name: fv.name,
        phone: fv.phone,
        purpose: `${fv.purpose} (Trusted Pass)`,
        visitor_type: fv.visitor_type,
        company: fv.company,
        vehicle_no: fv.vehicle_no,
        pass_code: generatePassCode(),
        host_household_id: fv.household_id,
        created_by: profile.id,
        status,
        is_preapproved: fv.auto_approve,
        approved_by: fv.auto_approve ? fv.created_by || profile.id : null,
        approved_at: fv.auto_approve ? nowIso : null,
        checked_in_by: canDirectCheckIn ? profile.id : null,
        checked_in_at: canDirectCheckIn ? nowIso : null,
        created_at: nowIso,
      },
    ])
    .select('*')
    .single();

  if (error) return res.status(500).json({ error: error.message });

  await appendEvent(canDirectCheckIn ? 'checkin' : 'create', profile.id, visitor.id, {
    from_frequent_visitor_id: fv.id,
    visitor: { name: visitor.name, pass_code: visitor.pass_code },
  });

  try {
    await notify.sendFcmToTopic(
      `household_${fv.household_id}`,
      canDirectCheckIn ? 'Trusted visitor checked in' : 'Trusted pass issued',
      `${fv.name} (${fv.purpose})`,
      { visitorId: visitor.id }
    );
  } catch (err) {
    console.error('notify error', err);
  }

  return res.json({ visitor });
});

// DELETE /api/frequent-visitors/:id
router.delete('/:id', async (req, res) => {
  const { profile } = req;
  const { id } = req.params;

  const { data: existing } = await supabaseAdmin
    .from('frequent_visitors')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!existing) return res.status(404).json({ error: 'Trusted pass not found' });

  const isAdmin = hasRole(profile, 'admin');
  const isHost = profile?.household_id === existing.household_id;
  if (!isAdmin && !isHost) {
    return res.status(403).json({ error: 'Not allowed to delete this trusted pass' });
  }

  const { error } = await supabaseAdmin.from('frequent_visitors').delete().eq('id', id);
  if (error) return res.status(500).json({ error: error.message });

  await appendEvent('frequent_visitor_deleted', profile.id, id, { name: existing.name });
  return res.json({ ok: true });
});

export default router;
