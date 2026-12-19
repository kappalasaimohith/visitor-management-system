import express from 'express';
import supabaseAdmin from '../supabaseClient.js';
import { appendEvent, hasRole } from '../utils/helpers.js';

const router = express.Router();

// GET /api/watchlist
router.get('/', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  try {
    let query = supabaseAdmin.from('watchlist').select('*').order('created_at', { ascending: false });

    if (!hasRole(profile, 'guard', 'admin')) {
      if (!profile.household_id) return res.json({ watchlist: [] });
      query = query.eq('scope', 'household').eq('household_id', profile.household_id);
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    const hhIds = [...new Set((data || []).map((w) => w.household_id).filter(Boolean))];
    let hhMap = {};
    if (hhIds.length) {
      const { data: households } = await supabaseAdmin
        .from('households')
        .select('id, name, flat_no')
        .in('id', hhIds);
      hhMap = Object.fromEntries((households || []).map((h) => [h.id, h]));
    }

    return res.json({
      watchlist: (data || []).map((w) => ({
        ...w,
        household: hhMap[w.household_id] || null,
      })),
    });
  } catch (err) {
    console.error('watchlist list error', err);
    return res.status(500).json({ error: 'Failed to load watchlist' });
  }
});

// POST /api/watchlist
router.post('/', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  const { name, phone, vehicle_no, reason, severity, scope, household_id } = req.body;
  if (!name || !String(name).trim() || !reason || !String(reason).trim()) {
    return res.status(400).json({ error: 'Name and reason are required' });
  }

  const isStaff = hasRole(profile, 'guard', 'admin');
  const finalScope = isStaff && scope === 'community' ? 'community' : 'household';
  const finalHouseholdId =
    finalScope === 'community'
      ? null
      : isStaff && household_id
      ? household_id
      : profile.household_id;

  if (finalScope === 'household' && !finalHouseholdId) {
    return res.status(400).json({ error: 'Household is required for household-scoped watchlist entries' });
  }

  const finalSeverity = severity === 'block' ? 'block' : 'warn';

  try {
    const { data, error } = await supabaseAdmin
      .from('watchlist')
      .insert([
        {
          name: String(name).trim(),
          phone: phone ? String(phone).trim() : null,
          vehicle_no: vehicle_no ? String(vehicle_no).trim().toUpperCase() : null,
          reason: String(reason).trim(),
          severity: finalSeverity,
          scope: finalScope,
          household_id: finalHouseholdId,
          created_by: profile.id,
          is_active: true,
        },
      ])
      .select('*')
      .single();

    if (error) return res.status(500).json({ error: error.message });

    await appendEvent('watchlist_added', profile.id, data.id, {
      name: data.name,
      severity: data.severity,
      scope: data.scope,
    });

    return res.json({ entry: data });
  } catch (err) {
    console.error('watchlist create error', err);
    return res.status(500).json({ error: 'Failed to create watchlist entry' });
  }
});

// PATCH /api/watchlist/:id
router.patch('/:id', async (req, res) => {
  const { profile } = req;
  const { id } = req.params;

  const { data: existing } = await supabaseAdmin
    .from('watchlist')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!existing) return res.status(404).json({ error: 'Watchlist entry not found' });

  const isStaff = hasRole(profile, 'guard', 'admin');
  const isOwner = existing.scope === 'household' && existing.household_id === profile?.household_id;
  if (!isStaff && !isOwner) {
    return res.status(403).json({ error: 'Not allowed to update this watchlist entry' });
  }

  const updates = {};
  if (req.body.is_active !== undefined) updates.is_active = Boolean(req.body.is_active);
  if (req.body.severity !== undefined) updates.severity = req.body.severity === 'block' ? 'block' : 'warn';
  if (req.body.reason !== undefined && String(req.body.reason).trim()) {
    updates.reason = String(req.body.reason).trim();
  }

  const { data, error } = await supabaseAdmin
    .from('watchlist')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();

  if (error) return res.status(500).json({ error: error.message });
  return res.json({ entry: data });
});

// DELETE /api/watchlist/:id
router.delete('/:id', async (req, res) => {
  const { profile } = req;
  const { id } = req.params;

  const { data: existing } = await supabaseAdmin
    .from('watchlist')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!existing) return res.status(404).json({ error: 'Watchlist entry not found' });

  const isStaff = hasRole(profile, 'guard', 'admin');
  const isOwner = existing.scope === 'household' && existing.household_id === profile?.household_id;
  if (!isStaff && !isOwner) {
    return res.status(403).json({ error: 'Not allowed to delete this watchlist entry' });
  }

  const { error } = await supabaseAdmin.from('watchlist').delete().eq('id', id);
  if (error) return res.status(500).json({ error: error.message });

  await appendEvent('watchlist_removed', profile.id, id, { name: existing.name });
  return res.json({ ok: true });
});

export default router;
