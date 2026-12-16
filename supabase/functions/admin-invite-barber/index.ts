// admin-invite-barber: give a barber a login (SPEC.md §5).
//
// Needs the service-role key (auth.admin), so it runs here and never on the
// device. Steps:
//   1. The caller must be signed in AND an admin (checked with the caller's
//      own JWT through public.is_admin(), so RLS rules apply as usual).
//   2. The barber must exist and not have a login yet.
//   3. If the email already has an account, link it; otherwise invite it
//      (Supabase sends the invitation email).
//   4. Make the profile a 'barber' (an admin stays admin, SPEC §2) and link
//      barbers.profile_id.
//
// The invited barber accepts the email, then sets a password in the app with
// "Forgot password?" (PKCE: the code verifier lives on their own device).
//
// Request:  POST { "barberId": uuid, "email": string }   (Authorization: Bearer <user JWT>)
// Response: 200 { "invited": boolean, "userId": uuid }
// Errors:   { "error": CODE } with NOT_ALLOWED (401/403), INVALID_BARBER (404),
//           INVALID_EMAIL (400), ALREADY_LINKED / ACCOUNT_IN_USE (409), INVITE_FAILED (502)

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** auth.admin has no "get by email": page through users (fine at salon scale). */
async function findUserIdByEmail(admin: SupabaseClient, email: string): Promise<string | null> {
  const perPage = 1000;
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const match = data.users.find((u) => u.email?.toLowerCase() === email);
    if (match) return match.id;
    if (data.users.length < perPage) return null;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) return json(500, { error: 'MISCONFIGURED' });

  // 1. Caller must be an admin.
  const authorization = req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json(401, { error: 'NOT_ALLOWED' });
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: isAdmin, error: roleError } = await caller.rpc('is_admin');
  if (roleError || isAdmin !== true) return json(403, { error: 'NOT_ALLOWED' });

  let body: { barberId?: unknown; email?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'INVALID_REQUEST' });
  }
  const barberId = typeof body.barberId === 'string' ? body.barberId : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!UUID.test(barberId)) return json(404, { error: 'INVALID_BARBER' });
  if (!EMAIL.test(email) || email.length > 254) return json(400, { error: 'INVALID_EMAIL' });

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 2. The barber, without a login yet.
  const { data: barber, error: barberError } = await admin
    .from('barbers')
    .select('id, profile_id, display_name')
    .eq('id', barberId)
    .maybeSingle();
  if (barberError) return json(500, { error: 'INVITE_FAILED' });
  if (!barber) return json(404, { error: 'INVALID_BARBER' });
  if (barber.profile_id) return json(409, { error: 'ALREADY_LINKED' });

  // 3. Existing account, or a new invitation.
  let userId: string | null;
  let invited = false;
  try {
    userId = await findUserIdByEmail(admin, email);
  } catch {
    return json(502, { error: 'INVITE_FAILED' });
  }
  if (userId) {
    const { data: other } = await admin
      .from('barbers')
      .select('id')
      .eq('profile_id', userId)
      .maybeSingle();
    if (other) return json(409, { error: 'ACCOUNT_IN_USE' });
  } else {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: barber.display_name },
    });
    if (error || !data.user) return json(502, { error: 'INVITE_FAILED' });
    userId = data.user.id;
    invited = true;
  }

  // 4. Role + link. The profile row is created by the on_auth_user_created trigger.
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role, full_name')
    .eq('id', userId)
    .single();
  if (profileError || !profile) return json(500, { error: 'INVITE_FAILED' });

  const changes: { role?: 'barber'; full_name?: string } = {};
  if (profile.role === 'customer') changes.role = 'barber';
  if (!profile.full_name) changes.full_name = barber.display_name;
  if (Object.keys(changes).length > 0) {
    const { error } = await admin.from('profiles').update(changes).eq('id', userId);
    if (error) return json(500, { error: 'INVITE_FAILED' });
  }

  // Only link if still unlinked (two admins inviting at once can't both win).
  const { data: linked, error: linkError } = await admin
    .from('barbers')
    .update({ profile_id: userId })
    .eq('id', barberId)
    .is('profile_id', null)
    .select('id');
  if (linkError) {
    return json(409, { error: linkError.code === '23505' ? 'ACCOUNT_IN_USE' : 'INVITE_FAILED' });
  }
  if (!linked || linked.length === 0) return json(409, { error: 'ALREADY_LINKED' });

  return json(200, { invited, userId });
});
