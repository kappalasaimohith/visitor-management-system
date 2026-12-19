import express from 'express';
import notify from '../notify.js';
import supabaseAdmin from '../supabaseClient.js';

const router = express.Router();

// POST /api/tokens/register { fcmToken, topics[] }
router.post('/register', async (req, res) => {
  const { profile } = req;
  const { fcmToken, topics, platform } = req.body;
  if (!fcmToken) return res.status(400).json({ error: 'Missing fcmToken' });

  try {
    if (profile?.id) {
      await supabaseAdmin.from('device_tokens').upsert(
        [
          {
            user_id: profile.id,
            token: fcmToken,
            topics: Array.isArray(topics) ? topics : [],
            platform: platform || 'web',
          },
        ],
        { onConflict: 'user_id,token' }
      );
    }

    for (const topic of topics || []) {
      await notify.sendFcmToTopic(topic, 'Subscribed', 'You are now subscribed', { fcmToken });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('token register error', err);
    res.status(500).json({ error: 'Failed to subscribe' });
  }
});

export default router;
