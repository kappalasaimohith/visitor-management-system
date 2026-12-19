import express from 'express';
import supabaseAdmin from '../supabaseClient.js';
import notify from '../notify.js';
import { appendEvent, hasRole } from '../utils/helpers.js';

const router = express.Router();

const VALID_CATEGORIES = ['security', 'medical', 'fire', 'maintenance', 'noise'];
const VALID_SEVERITIES = ['low', 'medium', 'high', 'critical'];

async function enrichIncidents(incidents) {
  if (!incidents || incidents.length === 0) return [];
  const userIds = [
    ...new Set(
      incidents.flatMap((i) => [i.reported_by, i.acknowledged_by, i.resolved_by]).filter(Boolean)
    ),
  ];
  const hhIds = [...new Set(incidents.map((i) => i.household_id).filter(Boolean))];

  const [usersRes, hhRes] = await Promise.all([
    userIds.length
      ? supabaseAdmin.from('users').select('id, display_name, role').in('id', userIds)
      : Promise.resolve({ data: [] }),
    hhIds.length
      ? supabaseAdmin.from('households').select('id, name, flat_no, block').in('id', hhIds)
      : Promise.resolve({ data: [] }),
  ]);

  const userMap = Object.fromEntries((usersRes.data || []).map((u) => [u.id, u]));
  const hhMap = Object.fromEntries((hhRes.data || []).map((h) => [h.id, h]));

  return incidents.map((inc) => ({
    ...inc,
    reporter_name: userMap[inc.reported_by]?.display_name || 'Resident',
    acknowledged_by_name: userMap[inc.acknowledged_by]?.display_name || null,
    resolved_by_name: userMap[inc.resolved_by]?.display_name || null,
    household: hhMap[inc.household_id] || null,
  }));
}

// GET /api/incidents
router.get('/', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  try {
    let query = supabaseAdmin.from('incidents').select('*').order('created_at', { ascending: false });

    if (!hasRole(profile, 'guard', 'admin')) {
      if (profile.household_id) {
        query = query.or(`reported_by.eq.${profile.id},household_id.eq.${profile.household_id}`);
      } else {
        query = query.eq('reported_by', profile.id);
      }
    }

    const { data, error } = await query.limit(150);
    if (error) return res.status(500).json({ error: error.message });

    const enriched = await enrichIncidents(data || []);
    return res.json({ incidents: enriched });
  } catch (err) {
    console.error('incidents list error', err);
    return res.status(500).json({ error: 'Failed to load incidents' });
  }
});

// POST /api/incidents
router.post('/', async (req, res) => {
  const { profile } = req;
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  const { title, category, severity, description, location } = req.body;
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Incident title is required' });
  }

  const finalCategory = VALID_CATEGORIES.includes(category) ? category : 'security';
  const finalSeverity = VALID_SEVERITIES.includes(severity) ? severity : 'medium';

  try {
    const { data, error } = await supabaseAdmin
      .from('incidents')
      .insert([
        {
          title: String(title).trim(),
          category: finalCategory,
          severity: finalSeverity,
          description: description ? String(description).trim() : null,
          location: location ? String(location).trim() : null,
          household_id: profile.household_id || null,
          reported_by: profile.id,
          status: 'open',
        },
      ])
      .select('*')
      .single();

    if (error) return res.status(500).json({ error: error.message });

    await appendEvent(finalSeverity === 'critical' ? 'sos_triggered' : 'incident_reported', profile.id, data.id, {
      title: data.title,
      category: data.category,
      severity: data.severity,
      location: data.location,
    });

    try {
      const prefix = finalSeverity === 'critical' ? 'SOS EMERGENCY' : 'Security Incident';
      await notify.sendFcmToTopic('guards', `${prefix}: ${data.title}`, data.location || data.description || '', {
        incidentId: data.id,
        severity: data.severity,
      });
    } catch (err) {
      console.error('incident notify error', err);
    }

    const [enriched] = await enrichIncidents([data]);
    return res.json({ incident: enriched });
  } catch (err) {
    console.error('create incident error', err);
    return res.status(500).json({ error: 'Failed to create incident' });
  }
});

// PATCH /api/incidents/:id - Acknowledge or Resolve incident
router.patch('/:id', async (req, res) => {
  const { profile } = req;
  const { id } = req.params;
  const { action, resolution_notes } = req.body;

  const { data: existing } = await supabaseAdmin
    .from('incidents')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!existing) return res.status(404).json({ error: 'Incident not found' });

  const isStaff = hasRole(profile, 'guard', 'admin');
  const isReporter = existing.reported_by === profile?.id;

  if (!isStaff && !(isReporter && action === 'resolve')) {
    return res.status(403).json({ error: 'Not allowed to update this incident' });
  }

  const nowIso = new Date().toISOString();
  const updates = {};
  if (action === 'acknowledge') {
    updates.status = 'acknowledged';
    updates.acknowledged_by = profile.id;
    updates.acknowledged_at = nowIso;
  } else if (action === 'resolve') {
    updates.status = 'resolved';
    updates.resolved_by = profile.id;
    updates.resolved_at = nowIso;
    if (resolution_notes) updates.resolution_notes = String(resolution_notes).trim();
    if (!existing.acknowledged_at) {
      updates.acknowledged_by = profile.id;
      updates.acknowledged_at = nowIso;
    }
  } else {
    return res.status(400).json({ error: 'Invalid action (must be acknowledge or resolve)' });
  }

  const { data, error } = await supabaseAdmin
    .from('incidents')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();

  if (error) return res.status(500).json({ error: error.message });

  await appendEvent(`incident_${action}d`, profile.id, id, {
    title: existing.title,
    resolution_notes: updates.resolution_notes || null,
  });

  const [enriched] = await enrichIncidents([data]);
  return res.json({ incident: enriched });
});

export default router;
