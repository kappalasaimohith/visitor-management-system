import express from 'express';
import supabaseAdmin from '../supabaseClient.js';
import notify from '../notify.js';
import { appendEvent, hasRole } from '../utils/helpers.js';

const router = express.Router();

// GET /api/parcels
router.get('/', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  try {
    let query = supabaseAdmin.from('parcels').select('*').order('created_at', { ascending: false });

    if (!hasRole(profile, 'guard', 'admin')) {
      if (!profile.household_id) return res.json({ parcels: [] });
      query = query.eq('household_id', profile.household_id);
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    const hhIds = [...new Set((data || []).map((p) => p.household_id).filter(Boolean))];
    let hhMap = {};
    if (hhIds.length) {
      const { data: households } = await supabaseAdmin
        .from('households')
        .select('id, name, flat_no, block')
        .in('id', hhIds);
      hhMap = Object.fromEntries((households || []).map((h) => [h.id, h]));
    }

    return res.json({
      parcels: (data || []).map((p) => ({
        ...p,
        household: hhMap[p.household_id] || null,
      })),
    });
  } catch (err) {
    console.error('parcels list error', err);
    return res.status(500).json({ error: 'Failed to load parcels' });
  }
});

// POST /api/parcels - Guard or Admin logs a parcel at gate
router.post('/', async (req, res) => {
  const { profile } = req;
  if (!hasRole(profile, 'guard', 'admin')) {
    return res.status(403).json({ error: 'Only guards or admins can log parcels at the gate' });
  }

  const { household_id, recipient_name, carrier, tracking_no, parcel_count, notes } = req.body;
  if (!household_id || !carrier || !String(carrier).trim()) {
    return res.status(400).json({ error: 'Household and carrier are required' });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('parcels')
      .insert([
        {
          household_id,
          recipient_name: recipient_name ? String(recipient_name).trim() : null,
          carrier: String(carrier).trim(),
          tracking_no: tracking_no ? String(tracking_no).trim() : null,
          parcel_count: Math.max(parseInt(parcel_count || '1', 10) || 1, 1),
          notes: notes ? String(notes).trim() : null,
          status: 'at_gate',
          received_by: profile.id,
          received_at: new Date().toISOString(),
        },
      ])
      .select('*')
      .single();

    if (error) return res.status(500).json({ error: error.message });

    await appendEvent('parcel_logged', profile.id, data.id, {
      carrier: data.carrier,
      household_id: data.household_id,
    });

    try {
      await notify.sendFcmToTopic(
        `household_${household_id}`,
        'Parcel waiting at gate',
        `${data.carrier} delivery${data.recipient_name ? ` for ${data.recipient_name}` : ''} arrived at gate`,
        { parcelId: data.id }
      );
    } catch (err) {
      console.error('notify error', err);
    }

    return res.json({ parcel: data });
  } catch (err) {
    console.error('create parcel error', err);
    return res.status(500).json({ error: 'Failed to log parcel' });
  }
});

// POST /api/parcels/:id/collect - Mark parcel collected
router.post('/:id/collect', async (req, res) => {
  const { profile } = req;
  const { id } = req.params;

  const { data: existing } = await supabaseAdmin
    .from('parcels')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!existing) return res.status(404).json({ error: 'Parcel not found' });

  const allowed =
    hasRole(profile, 'guard', 'admin') || profile?.household_id === existing.household_id;

  if (!allowed) return res.status(403).json({ error: 'Not allowed to update this parcel' });
  if (existing.status === 'collected') {
    return res.status(400).json({ error: 'Parcel already marked as collected' });
  }

  const { data, error } = await supabaseAdmin
    .from('parcels')
    .update({
      status: 'collected',
      collected_by: profile.id,
      collected_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single();

  if (error) return res.status(500).json({ error: error.message });

  await appendEvent('parcel_collected', profile.id, id, { carrier: existing.carrier });
  return res.json({ parcel: data });
});

// DELETE /api/parcels/:id
router.delete('/:id', async (req, res) => {
  const { profile } = req;
  if (!hasRole(profile, 'guard', 'admin')) {
    return res.status(403).json({ error: 'Only guards or admins can remove parcel entries' });
  }

  const { id } = req.params;
  const { error } = await supabaseAdmin.from('parcels').delete().eq('id', id);
  if (error) return res.status(500).json({ error: error.message });
  return res.json({ ok: true });
});

export default router;
