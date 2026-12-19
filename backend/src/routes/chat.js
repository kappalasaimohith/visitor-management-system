import express from 'express';
import callGemini from '../ai/gemini.js';
import supabaseAdmin from '../supabaseClient.js';
import notify from '../notify.js';
import { appendEvent, generatePassCode, getPrimaryRole, hasRole } from '../utils/helpers.js';

const router = express.Router();

function parseStructuredGeminiResponse(response) {
  const firstCandidate = response?.candidates?.[0];
  const firstPart = firstCandidate?.content?.parts?.[0];
  if (!firstPart || typeof firstPart.text !== 'string') return null;

  try {
    return JSON.parse(firstPart.text);
  } catch {
    const jsonMatch = firstPart.text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]);
      } catch {
        return { text: firstPart.text };
      }
    }
    return { text: firstPart.text };
  }
}

function fallbackParseCommand(message) {
  const cleanMsg = message.split('\n\nCurrent visitors:')[0].trim();
  const lc = cleanMsg.toLowerCase();

  if (lc.includes('who is inside') || lc.includes('checked in') || lc.includes('inside now')) {
    return { action: 'list_visitors', statusFilter: 'checked_in' };
  }
  if (lc.includes('pending') && (lc.includes('show') || lc.includes('list') || lc.includes('who'))) {
    return { action: 'list_visitors', statusFilter: 'pending' };
  }
  if (lc.startsWith('broadcast:')) {
    const content = cleanMsg.slice(cleanMsg.indexOf(':') + 1).trim();
    return {
      action: 'broadcast_message',
      title: content.slice(0, 48) || 'Announcement',
      message: content,
      isUrgent: lc.includes('urgent') || lc.includes('emergency'),
    };
  }

  const nameMatch = cleanMsg.match(
    /(?:approve|deny|reject|check\s*in|checkin|check\s*out|checkout)\s+([a-zA-Z0-9 ._-]+)/i
  );
  if (nameMatch) {
    const targetName = nameMatch[1].split(/\s+-\s+|\s+because\s+/i)[0].trim();
    if (lc.includes('approve')) return { action: 'approve_visitor', visitorName: targetName };
    if (lc.includes('deny') || lc.includes('reject')) {
      const reason = cleanMsg.split(/\s+-\s+|\s+because\s+/i)[1]?.trim() || 'Denied via AI Copilot';
      return { action: 'deny_visitor', visitorName: targetName, reason };
    }
    if (lc.includes('check in') || lc.includes('checkin')) {
      return { action: 'checkin_visitor', visitorName: targetName };
    }
    if (lc.includes('check out') || lc.includes('checkout')) {
      return { action: 'checkout_visitor', visitorName: targetName };
    }
  }

  return null;
}

router.post('/', async (req, res) => {
  const { profile } = req;
  const { message } = req.body;
  if (!message) return res.status(400).json({ error: 'missing message' });
  if (!profile) return res.status(401).json({ error: 'Not authenticated' });

  const role = getPrimaryRole(profile);
  const cleanUserPrompt = String(message).split('\n\nCurrent visitors:')[0].trim();

  const prompt = `You are GateFlow Security Copilot for a residential Visitor Management System.
User role: ${role}
Available JSON actions:
- approve_visitor: { "action": "approve_visitor", "visitorName": string }
- deny_visitor: { "action": "deny_visitor", "visitorName": string, "reason"?: string }
- checkin_visitor: { "action": "checkin_visitor", "visitorName": string }
- checkout_visitor: { "action": "checkout_visitor", "visitorName": string }
- create_guest_pass: { "action": "create_guest_pass", "visitorName": string, "purpose"?: string, "visitorType"?: "guest"|"delivery"|"cab"|"service"|"contractor", "phone"?: string, "vehicleNo"?: string, "startTime"?: ISO8601, "endTime"?: ISO8601 }
- broadcast_message: { "action": "broadcast_message", "title": string, "message": string, "isUrgent"?: boolean } (admin only)
- list_visitors: { "action": "list_visitors", "statusFilter"?: "pending"|"approved"|"checked_in"|"all" }
- chat reply: { "text": string }

Current date/time: ${new Date().toISOString()}
User request: "${message}"
Respond with valid JSON only.`;

  let structured = null;
  try {
    const response = await callGemini(prompt);
    structured = parseStructuredGeminiResponse(response);
  } catch (err) {
    console.warn('Gemini unavailable, using fallback parser:', err.message);
    structured = fallbackParseCommand(cleanUserPrompt);
  }

  if (!structured || !structured.action) {
    const fallback = fallbackParseCommand(cleanUserPrompt);
    if (fallback) {
      structured = fallback;
    } else {
      return res.json({
        reply:
          structured?.text ||
          'I can help approve/deny visitors, check guests in/out, create pre-approved guest passes, list pending/inside visitors, or send admin broadcasts.',
      });
    }
  }

  try {
    // 1. List visitors / gate summary
    if (structured.action === 'list_visitors') {
      let query = supabaseAdmin.from('visitors').select('*');
      if (role === 'resident') {
        if (!profile.household_id) return res.json({ reply: 'No household is linked to your profile.' });
        query = query.eq('host_household_id', profile.household_id);
      }
      const statusFilter = structured.statusFilter || 'all';
      if (statusFilter !== 'all') {
        query = query.eq('status', statusFilter);
      }
      const { data: list, error } = await query.order('created_at', { ascending: false }).limit(10);
      if (error) return res.status(500).json({ error: error.message });

      if (!list || list.length === 0) {
        return res.json({
          reply: `No ${statusFilter === 'all' ? '' : statusFilter.replace('_', ' ') + ' '}visitors found.`,
          visitors: [],
        });
      }

      const lines = list
        .map((v) => `• ${v.name} (${v.status.replace('_', ' ')}) — Pass ${v.pass_code || 'N/A'}`)
        .join('\n');
      return res.json({
        result: 'visitors_listed',
        visitors: list,
        reply: `Found ${list.length} visitor(s):\n${lines}`,
      });
    }

    // 2. Broadcast message (admin only)
    if (structured.action === 'broadcast_message') {
      if (!hasRole(profile, 'admin')) {
        return res.json({ reply: 'Only administrators can send community broadcasts.' });
      }
      const title = structured.title || 'Community Announcement';
      const messageText = structured.message || structured.title || '';
      const isUrgent = Boolean(structured.isUrgent || structured.is_urgent);

      const { data: broadcast, error: bErr } = await supabaseAdmin
        .from('broadcasts')
        .insert([
          {
            title,
            message: messageText,
            category: isUrgent ? 'emergency' : 'general',
            created_by: profile.id,
            is_urgent: isUrgent,
          },
        ])
        .select('*')
        .single();

      if (bErr) return res.status(500).json({ error: bErr.message });

      try {
        const notificationTitle = isUrgent ? `URGENT: ${title}` : title;
        await notify.sendFcmToTopic('all_users', notificationTitle, messageText, {
          broadcastId: broadcast.id,
          type: 'broadcast',
        });
      } catch (err) {
        console.error('broadcast notification error', err);
      }

      await appendEvent('broadcast', profile.id, broadcast.id, {
        title,
        message: messageText,
        is_urgent: isUrgent,
      });

      return res.json({
        result: 'broadcast_sent',
        broadcast,
        reply: `Broadcast posted: "${title}"`,
      });
    }

    // 3. Create Guest Pass (works for NEW or existing visitors!)
    if (structured.action === 'create_guest_pass') {
      if (!structured.visitorName) {
        return res.json({ reply: 'Please include the visitor name to create a guest pass.' });
      }

      if (role === 'guard') {
        return res.json({ reply: 'Guards should log walk-in visitors from Gate Control.' });
      }
      if (!profile.household_id) {
        return res.json({ reply: 'Your account is not linked to a household yet.' });
      }

      const passCode = generatePassCode();
      const nowIso = new Date().toISOString();
      const startIso = structured.startTime ? new Date(structured.startTime).toISOString() : nowIso;
      const endIso = structured.endTime
        ? new Date(structured.endTime).toISOString()
        : new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

      const { data: guestPass, error: gpErr } = await supabaseAdmin
        .from('visitors')
        .insert([
          {
            name: structured.visitorName.trim(),
            phone: structured.phone || null,
            purpose: structured.purpose || 'Guest Pass',
            visitor_type: ['guest', 'delivery', 'cab', 'service', 'contractor'].includes(
              structured.visitorType
            )
              ? structured.visitorType
              : 'guest',
            vehicle_no: structured.vehicleNo ? String(structured.vehicleNo).toUpperCase() : null,
            pass_code: passCode,
            host_household_id: profile.household_id,
            created_by: profile.id,
            status: 'approved',
            is_preapproved: true,
            approved_by: profile.id,
            approved_at: nowIso,
            scheduled_from: startIso,
            scheduled_to: endIso,
            created_at: nowIso,
          },
        ])
        .select('*')
        .single();

      if (gpErr) return res.status(500).json({ error: gpErr.message });

      await appendEvent('guest_pass_created', profile.id, guestPass.id, {
        visitor: { name: guestPass.name, pass_code: passCode },
        purpose: guestPass.purpose,
      });

      try {
        await notify.sendFcmToTopic(
          `household_${profile.household_id}`,
          'Guest Pass Created',
          `${guestPass.name} — Pass Code ${passCode}`,
          { visitorId: guestPass.id }
        );
      } catch (err) {
        console.error('notify error', err);
      }

      return res.json({
        result: 'guest_pass_created',
        visitor: guestPass,
        reply: `Pre-approved guest pass created for ${guestPass.name}. Gate Pass Code: ${passCode}`,
      });
    }

    // 4. Actions on an existing visitor: find within caller's RBAC scope
    if (!structured.visitorName) {
      return res.json({ reply: 'Please specify the visitor name.' });
    }

    let lookup = supabaseAdmin
      .from('visitors')
      .select('*')
      .ilike('name', `%${structured.visitorName.trim()}%`)
      .order('created_at', { ascending: false })
      .limit(1);

    if (role === 'resident') {
      if (!profile.household_id) {
        return res.json({ reply: 'No household is linked to your profile.' });
      }
      lookup = lookup.eq('host_household_id', profile.household_id);
    }

    const { data: visitors } = await lookup;
    const v = visitors?.[0];
    if (!v) {
      return res.json({ reply: `No visitor found matching "${structured.visitorName}".` });
    }

    const isAdmin = hasRole(profile, 'admin');
    const isGuard = hasRole(profile, 'guard');
    const isHostResident = profile.household_id === v.host_household_id;

    if (structured.action === 'approve_visitor') {
      if (!isAdmin && !isHostResident && !isGuard) {
        return res.json({ reply: 'You are not allowed to approve this visitor.' });
      }
      if (v.status !== 'pending') {
        return res.json({ reply: `Cannot approve ${v.name}: current status is ${v.status}.` });
      }

      const { data: updated, error: upErr } = await supabaseAdmin
        .from('visitors')
        .update({
          status: 'approved',
          approved_by: profile.id,
          approved_at: new Date().toISOString(),
        })
        .eq('id', v.id)
        .select('*')
        .single();

      if (upErr) return res.status(500).json({ error: upErr.message });

      await appendEvent('approval', profile.id, v.id, {
        prevStatus: v.status,
        newStatus: 'approved',
        visitor: { name: updated.name },
      });

      return res.json({
        result: 'approved',
        visitor: updated,
        reply: `Approved ${updated.name}. Gate Pass Code: ${updated.pass_code}`,
      });
    }

    if (structured.action === 'deny_visitor') {
      if (!isAdmin && !isHostResident && !isGuard) {
        return res.json({ reply: 'You are not allowed to deny this visitor.' });
      }
      if (v.status !== 'pending') {
        return res.json({ reply: `Cannot deny ${v.name}: current status is ${v.status}.` });
      }

      const { data: updated, error: upErr } = await supabaseAdmin
        .from('visitors')
        .update({
          status: 'denied',
          denied_by: profile.id,
          denied_at: new Date().toISOString(),
          denied_reason: structured.reason || null,
        })
        .eq('id', v.id)
        .select('*')
        .single();

      if (upErr) return res.status(500).json({ error: upErr.message });

      await appendEvent('deny', profile.id, v.id, {
        reason: structured.reason || null,
        visitor: { name: updated.name },
      });

      return res.json({
        result: 'denied',
        visitor: updated,
        reply: `Denied entry for ${updated.name}.`,
      });
    }

    if (structured.action === 'checkin_visitor') {
      if (!isGuard && !isAdmin) {
        return res.json({ reply: 'Only guards or admins can check visitors in at the gate.' });
      }
      if (v.status !== 'approved') {
        return res.json({ reply: `Cannot check in ${v.name}: status is ${v.status} (must be approved).` });
      }

      const { data: updated, error: upErr } = await supabaseAdmin
        .from('visitors')
        .update({
          status: 'checked_in',
          checked_in_by: profile.id,
          checked_in_at: new Date().toISOString(),
        })
        .eq('id', v.id)
        .select('*')
        .single();

      if (upErr) return res.status(500).json({ error: upErr.message });

      await appendEvent('checkin', profile.id, v.id, { visitor: { name: updated.name } });

      return res.json({
        result: 'checked_in',
        visitor: updated,
        reply: `Checked in ${updated.name}.`,
      });
    }

    if (structured.action === 'checkout_visitor') {
      if (!isGuard && !isAdmin) {
        return res.json({ reply: 'Only guards or admins can check visitors out.' });
      }
      if (v.status !== 'checked_in') {
        return res.json({ reply: `Cannot check out ${v.name}: status is ${v.status} (must be checked in).` });
      }

      const { data: updated, error: upErr } = await supabaseAdmin
        .from('visitors')
        .update({
          status: 'checked_out',
          checked_out_by: profile.id,
          checked_out_at: new Date().toISOString(),
        })
        .eq('id', v.id)
        .select('*')
        .single();

      if (upErr) return res.status(500).json({ error: upErr.message });

      await appendEvent('checkout', profile.id, v.id, { visitor: { name: updated.name } });

      return res.json({
        result: 'checked_out',
        visitor: updated,
        reply: `Checked out ${updated.name}.`,
      });
    }

    return res.json({ reply: structured.text || 'Command not recognized.' });
  } catch (err) {
    console.error('chat execution error:', err);
    return res.status(500).json({ error: 'Failed to process AI request' });
  }
});

export default router;
