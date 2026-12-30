/* LinkedHub Supabase client bootstrap.
 * Only the publishable/anon key belongs in browser code. Never add a service-role key here.
 */
(function () {
  'use strict';
  const SUPABASE_URL = 'https://vyrwvfdcmlabveqcwziy.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_QH-Fmkw5fzpJ-qVs-_oRoA_Zo68DsCl';

  function announce(detail) {
    window.dispatchEvent(new CustomEvent('linkedhub:supabase', { detail }));
  }

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    announce({ status: 'sdk-unavailable', error: 'Supabase SDK did not load.' });
    return;
  }

  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
      flowType: 'pkce'
    },
    realtime: { params: { eventsPerSecond: 10 } }
  });

  const api = {
    url: SUPABASE_URL,
    client,
    sendEmailOtp(email, metadata = {}) {
      return client.auth.signInWithOtp({
        email: String(email || '').trim().toLowerCase(),
        options: { shouldCreateUser: true, data: metadata }
      });
    },
    verifyEmailOtp(email, token) {
      return client.auth.verifyOtp({
        email: String(email || '').trim().toLowerCase(),
        token: String(token || '').trim(),
        type: 'email'
      });
    },
    getSession() {
      return client.auth.getSession();
    },
    signOut() {
      return client.auth.signOut();
    },
    async ensureProfile(user, values = {}) {
      if (!user || !user.id) throw new Error('A signed-in user is required.');
      const metadata = user.user_metadata || {};
      const row = {
        id: user.id,
        username: values.username || metadata.username || null,
        full_name: values.full_name || metadata.full_name || metadata.name || '',
        avatar_url: values.avatar_url || metadata.avatar_url || null,
        updated_at: new Date().toISOString()
      };
      const { data, error } = await client.from('profiles')
        .upsert(row, { onConflict: 'id' })
        .select()
        .single();
      if (error) throw error;
      return data;
    }
  };

  window.LinkedHubSupabase = api;
  client.auth.onAuthStateChange((event, session) => {
    announce({ status: 'ready', authEvent: event, authenticated: !!session?.user });
  });

  client.from('profiles').select('id').limit(1).then(({ error }) => {
    announce(error
      ? { status: 'error', error: error.message }
      : { status: 'connected', url: SUPABASE_URL });
  }).catch(error => announce({ status: 'error', error: error.message }));
})();