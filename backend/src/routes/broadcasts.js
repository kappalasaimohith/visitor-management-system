import express from 'express';
import supabaseAdmin from '../supabaseClient.js';
import notify from '../notify.js';
import { appendEvent, hasRole } from '../utils/helpers.js';

const router = express.Router();

const VALID_CATEGORIES = ['general', 'maintenance', 'security', 'emergency'];

// GET /api/broadcasts - List broadcasts (all authenticated users)
router.get('/', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '50', 10) || 50, 100);

  try {
    const { data, error } = await supabaseAdmin
      .from('broadcasts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) return res.status(500).json({ error: error.message });

    const creatorIds = [...new Set((data || []).map((b) => b.created_by).filter(Boolean))];
    let userMap = {};
    if (creatorIds.length) {
      const { data: users } = await supabaseAdmin
        .from('users')
        .select('id, display_name')
        .in('id', creatorIds);
      userMap = Object.fromEntries((users || []).map((u) => [u.id, u.display_name]));
    }

    return res.json({
      broadcasts: (data || []).map((b) => ({
        ...b,
        created_by_name: userMap[b.created_by] || 'Community Admin',
      })),
    });
  } catch (err) {
    console.error('broadcasts list error', err);
    return res.status(500).json({ error: 'Failed to fetch broadcasts' });
  }
});

// POST /api/broadcasts - Create broadcast (admin only)
router.post('/', async (req, res) => {
  const { profile } = req;
  const { title, message, expires_at, is_urgent, category } = req.body;

  if (!profile) return res.status(403).json({ error: 'Missing profile' });
  if (!hasRole(profile, 'admin')) {
    return res.status(403).json({ error: 'Only admins can create broadcasts' });
  }

  if (!title || !String(title).trim() || !message || !String(message).trim()) {
    return res.status(400).json({ error: 'Title and message are required' });
  }

  const cleanCategory = VALID_CATEGORIES.includes(category) ? category : is_urgent ? 'emergency' : 'general';

  try {
    const { data, error } = await supabaseAdmin
      .from('broadcasts')
      .insert([
        {
          title: String(title).trim(),
          message: String(message).trim(),
          category: cleanCategory,
          created_by: profile.id,
          expires_at: expires_at ? new Date(expires_at).toISOString() : null,
          is_urgent: Boolean(is_urgent),
        },
      ])
      .select('*')
      .single();

    if (error) return res.status(500).json({ error: error.message });

    await appendEvent('broadcast', profile.id, data.id, {
      title: data.title,
      category: cleanCategory,
      is_urgent: Boolean(is_urgent),
    });

    try {
      const notificationTitle = is_urgent ? `URGENT: ${data.title}` : data.title;
      await notify.sendFcmToTopic('all_users', notificationTitle, data.message, {
        broadcastId: data.id,
        type: 'broadcast',
      });
    } catch (err) {
      console.error('broadcast notification error', err);
    }

    return res.json({
      broadcast: {
        ...data,
        created_by_name: profile.display_name || 'Community Admin',
      },
    });
  } catch (err) {
    console.error('broadcast create error', err);
    return res.status(500).json({ error: 'Failed to create broadcast' });
  }
});

// DELETE /api/broadcasts/:id - Admin deletes a broadcast
router.delete('/:id', async (req, res) => {
  const { profile } = req;
  if (!hasRole(profile, 'admin')) {
    return res.status(403).json({ error: 'Only admins can delete broadcasts' });
  }

  const { id } = req.params;
  const { error } = await supabaseAdmin.from('broadcasts').delete().eq('id', id);
  if (error) return res.status(500).json({ error: error.message });

  await appendEvent('broadcast_deleted', profile.id, id, {});
  return res.json({ ok: true });
});

export default router;
