// Middleware to validate incoming Authorization: Bearer <access_token>
import supabaseAdmin from './supabaseClient.js';

export default async function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '').trim();
  if (!token) return res.status(401).json({ error: 'No token' });

  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ error: 'Invalid token' });
    }

    req.user = data.user;

    let { data: userRow, error: userErr } = await supabaseAdmin
      .from('users')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();

    if (userErr) {
      console.error('auth user lookup error:', userErr);
      return res.status(500).json({ error: 'Failed to load user record' });
    }

    if (!userRow) {
      const displayName =
        data.user.user_metadata?.name ||
        data.user.user_metadata?.full_name ||
        data.user.email ||
        'New User';
      const registeredRole = ['resident', 'guard', 'admin'].includes(data.user.user_metadata?.role)
        ? data.user.user_metadata.role
        : 'resident';

      let householdId = null;
      if (registeredRole === 'resident') {
        const joinCode = String(data.user.user_metadata?.join_code || '').trim().toUpperCase();
        if (joinCode) {
          const { data: existingHh } = await supabaseAdmin
            .from('households')
            .select('id')
            .ilike('join_code', joinCode)
            .maybeSingle();
          householdId = existingHh?.id || null;
        }

        if (!householdId) {
          const { data: household, error: hhErr } = await supabaseAdmin
            .from('households')
            .insert([
              {
                name: data.user.user_metadata?.household_name || `${displayName}'s Household`,
                flat_no: data.user.user_metadata?.flat_no || null,
                block: data.user.user_metadata?.block || null,
              },
            ])
            .select('*')
            .maybeSingle();

          if (hhErr) {
            console.error('auth bootstrap household error:', hhErr);
            return res.status(500).json({ error: 'Failed to bootstrap household' });
          }
          householdId = household?.id || null;
        }
      }

      const { data: insertedUser, error: insErr } = await supabaseAdmin
        .from('users')
        .upsert(
          [
            {
              id: data.user.id,
              display_name: displayName,
              email: data.user.email || null,
              phone: data.user.user_metadata?.phone || null,
              household_id: householdId,
              role: registeredRole,
              roles: [registeredRole],
            },
          ],
          { onConflict: 'id' }
        )
        .select('*')
        .maybeSingle();

      if (insErr) {
        console.error('auth bootstrap user error:', insErr);
        return res.status(500).json({ error: 'Failed to bootstrap user' });
      }

      userRow = insertedUser;
    }

    if (userRow?.is_active === false) {
      return res.status(403).json({ error: 'Your account has been deactivated. Contact an administrator.' });
    }

    // Normalize role and roles[] so all routes work consistently
    if (userRow.role && (!Array.isArray(userRow.roles) || userRow.roles.length === 0)) {
      userRow.roles = [userRow.role];
    } else if (Array.isArray(userRow.roles) && userRow.roles.length > 0 && !userRow.role) {
      userRow.role = userRow.roles[0];
    } else if (!userRow.role) {
      userRow.role = 'resident';
      userRow.roles = ['resident'];
    }

    req.profile = userRow;
    next();
  } catch (err) {
    console.error('auth error', err);
    return res.status(500).json({ error: 'Auth validation failed' });
  }
}
