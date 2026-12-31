/* LinkedHub Supabase client + email OTP gate.
 * Browser-safe publishable key only. Never put a service-role key in this file.
 */
(function () {
  'use strict';
  const SUPABASE_URL = 'https://vyrwvfdcmlabveqcwziy.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_QH-Fmkw5fzpJ-qVs-_oRoA_Zo68DsCl';
  const announce = detail => window.dispatchEvent(new CustomEvent('linkedhub:supabase', { detail }));

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    announce({ status: 'sdk-unavailable', error: 'Supabase SDK did not load.' });
    window.LinkedHubSupabase = { requireAuth: callback => showFatal('Supabase could not load. Check your internet connection and reload.') };
    return;
  }

  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true, flowType: 'pkce' },
    realtime: { params: { eventsPerSecond: 10 } }
  });

  const RESUMABLE_THRESHOLD = 6 * 1024 * 1024;
  const RESUMABLE_PATHS_KEY = 'linkedhub-resumable-object-paths-v1';
  function resumablePath(bucket, ownerId, file, createPath) {
    const key = [bucket, ownerId, file.name, file.size, file.lastModified, file.type].join('|');
    let paths = {};
    try { paths = JSON.parse(localStorage.getItem(RESUMABLE_PATHS_KEY) || '{}') || {}; } catch {}
    if (paths[key]) return { path: paths[key], key };
    const path = createPath();
    paths[key] = path;
    try { localStorage.setItem(RESUMABLE_PATHS_KEY, JSON.stringify(paths)); } catch {}
    return { path, key };
  }
  function clearResumablePath(key) {
    try {
      const paths = JSON.parse(localStorage.getItem(RESUMABLE_PATHS_KEY) || '{}') || {};
      delete paths[key];
      localStorage.setItem(RESUMABLE_PATHS_KEY, JSON.stringify(paths));
    } catch {}
  }
  async function uploadStorageObject(bucket, path, file, pathKey) {
    if (file.size <= RESUMABLE_THRESHOLD) {
      const { data, error } = await client.storage.from(bucket).upload(path, file, {
        contentType: file.type, cacheControl: '3600', upsert: false
      });
      if (error) throw error;
      if (pathKey) clearResumablePath(pathKey);
      return data;
    }
    const tus = window.tus;
    if (!tus || typeof tus.Upload !== 'function') {
      throw new Error('Resumable upload support did not load. Reload the app and try again; your file was not uploaded.');
    }
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    const session = sessionData.session;
    if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.');
    const endpoint = SUPABASE_URL.replace('.supabase.co', '.storage.supabase.co') + '/storage/v1/upload/resumable';
    const fingerprint = async () => ['linkedhub', bucket, path, file.name, file.size, file.lastModified].join(':');
    return new Promise((resolve, reject) => {
      const upload = new tus.Upload(file, {
        endpoint,
        retryDelays: [0, 3000, 5000, 10000, 20000],
        headers: {
          authorization: 'Bearer ' + session.access_token,
          apikey: SUPABASE_PUBLISHABLE_KEY,
          'x-upsert': 'false'
        },
        uploadDataDuringCreation: true,
        removeFingerprintOnSuccess: true,
        fingerprint,
        metadata: {
          bucketName: bucket,
          objectName: path,
          contentType: file.type,
          cacheControl: '3600'
        },
        chunkSize: RESUMABLE_THRESHOLD,
        onError(error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        },
        onProgress(bytesUploaded, bytesTotal) {
          announce({
            status: 'storage-upload-progress', bucket, fileName: file.name,
            bytesUploaded, bytesTotal,
            percent: bytesTotal ? Math.round(bytesUploaded / bytesTotal * 100) : 0
          });
        },
        onSuccess() {
          clearResumablePath(pathKey);
          announce({ status: 'storage-upload-complete', bucket, fileName: file.name, path });
          resolve({ path });
        }
      });
      upload.findPreviousUploads().then(previous => {
        if (previous.length) upload.resumeFromPreviousUpload(previous[0]);
        upload.start();
      }).catch(reject);
    });
  }

  async function ensureProfile(user, values = {}) {
    if (!user || !user.id) throw new Error('A signed-in user is required.');
    const { data: current, error: readError } = await client.from('profiles')
      .select('id,username,full_name,bio,avatar_url,banner_url,avatar_path,banner_path,avatar_position_x,avatar_position_y,avatar_zoom,banner_position_x,banner_position_y,banner_zoom').eq('id', user.id).maybeSingle();
    if (readError) throw readError;
    const meta = user.user_metadata || {};
    const requestedUsername = String(values.username || current?.username || meta.username || '').trim().toLowerCase();
    if (requestedUsername) {
      const { data: owner, error: usernameReadError } = await client.from('profiles')
        .select('id').eq('username', requestedUsername).neq('id', user.id).maybeSingle();
      if (usernameReadError) throw usernameReadError;
      if (owner) throw new Error('That username is already taken. Please choose another username.');
    }
    const row = {
      id: user.id,
      username: requestedUsername || null,
      full_name: values.full_name || current?.full_name || meta.full_name || meta.name || user.email?.split('@')[0] || '',
      bio: values.bio ?? current?.bio ?? '',
      avatar_url: values.avatar_url ?? current?.avatar_url ?? meta.avatar_url ?? null,
      banner_url: values.banner_url ?? current?.banner_url ?? null,
      avatar_path: values.avatar_path ?? current?.avatar_path ?? null,
      banner_path: values.banner_path ?? current?.banner_path ?? null,
      avatar_position_x: current?.avatar_position_x ?? 50,
      avatar_position_y: current?.avatar_position_y ?? 50,
      avatar_zoom: current?.avatar_zoom ?? 100,
      banner_position_x: current?.banner_position_x ?? 50,
      banner_position_y: current?.banner_position_y ?? 50,
      banner_zoom: current?.banner_zoom ?? 100,
      updated_at: new Date().toISOString()
    };
    const { data, error } = await client.from('profiles')
      .upsert(row, { onConflict: 'id' }).select().single();
    if (error) {
      if (error.code === '23505' && String(error.message || '').includes('username')) {
        throw new Error('That username is already taken. Please choose another username.');
      }
      throw error;
    }
    return data;
  }

  let feedRealtimeChannel = null;
  let channelsRealtimeChannel = null;
  let directRealtimeChannel = null;
  async function startFeedRealtime() {
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    const user = data.session?.user;
    if (!user) throw new Error('A signed-in user is required for Feed updates.');
    if (feedRealtimeChannel) await client.removeChannel(feedRealtimeChannel);
    feedRealtimeChannel = client.channel('linkedhub-feed-' + user.id);
    for (const table of ['feed_posts', 'feed_post_likes', 'feed_post_comments', 'feed_post_reposts']) {
      feedRealtimeChannel.on('postgres_changes', {
        event: '*', schema: 'public', table
      }, payload => announce({
        status: 'feed-change',
        table: payload.table,
        event: payload.eventType
      }));
    }
    feedRealtimeChannel.on('postgres_changes', {
      event: '*', schema: 'public', table: 'profiles'
    }, payload => announce({
      status: 'profile-change',
      profile: payload.new || payload.old || null,
      event: payload.eventType
    }));
    for (const table of ['conversations', 'conversation_members', 'messages', 'conversation_group_settings', 'group_announcements', 'group_topics', 'group_topic_messages', 'group_topic_reactions', 'group_invites', 'group_join_requests']) {
      feedRealtimeChannel.on('postgres_changes', {
        event: '*', schema: 'public', table
      }, payload => announce({
        status: 'conversation-list-change',
        table: payload.table,
        conversationId: payload.new?.conversation_id || payload.old?.conversation_id || payload.new?.id || payload.old?.id || null,
        senderId: payload.new?.sender_id || null,
        event: payload.eventType
      }));
    }
    for (const table of ['channels', 'channel_members', 'channel_posts', 'channel_comments', 'channel_comment_reactions']) {
      feedRealtimeChannel.on('postgres_changes', {
        event: '*', schema: 'public', table
      }, payload => announce({
        status: 'channels-change',
        table: payload.table,
        channelId: payload.new?.channel_id || payload.old?.channel_id || payload.new?.id || payload.old?.id || null,
        event: payload.eventType
      }));
    }
    feedRealtimeChannel.subscribe(status => {
      announce({ status: 'feed-realtime', state: status });
    });
    return feedRealtimeChannel;
  }

  const api = {
    url: SUPABASE_URL,
    client,
    startFeedRealtime,
    async loadRemoteChannels() {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const [channels, memberships, posts, comments, reactions] = await Promise.all([
        client.from('channels').select('id,owner_id,name,handle,description,avatar_url,created_at').order('created_at', { ascending: false }).limit(200),
        client.from('channel_members').select('channel_id,user_id,role').eq('user_id', user.id),
        client.from('channel_posts').select('id,channel_id,author_id,body,created_at,pinned_at').order('created_at', { ascending: false }).limit(500),
        client.from('channel_comments').select('id,post_id,author_id,parent_id,body,created_at,pinned_at').order('created_at', { ascending: true }).limit(1000),
        client.from('channel_comment_reactions').select('comment_id,user_id,emoji').limit(5000)
      ]);
      const failure = channels.error || memberships.error || posts.error || comments.error || reactions.error;
      if (failure) throw failure;
      const ids = [...new Set([...(channels.data || []).map(x => x.owner_id), ...(posts.data || []).map(x => x.author_id), ...(comments.data || []).map(x => x.author_id)])];
      const { data: profiles, error: profileError } = ids.length
        ? await client.from('profiles').select('id,full_name,username,avatar_url').in('id', ids)
        : { data: [], error: null };
      if (profileError) throw profileError;
      const profileMap = new Map((profiles || []).map(p => [p.id, p]));
      const memberMap = new Map((memberships.data || []).map(m => [m.channel_id, m]));
      const channelIds = (channels.data || []).map(row => row.id);
      const { data: subscriberCounts, error: countError } = channelIds.length
        ? await client.rpc('get_channel_subscriber_counts', { p_channel_ids: channelIds })
        : { data: [], error: null };
      if (countError) throw countError;
      const subscriberCountMap = new Map((subscriberCounts || []).map(row => [row.channel_id, Number(row.subscriber_count) || 0]));
      const reactionMap = new Map();
      for (const row of reactions.data || []) {
        const item = reactionMap.get(row.comment_id) || { counts: {}, mine: [] };
        item.counts[row.emoji] = (item.counts[row.emoji] || 0) + 1;
        if (row.user_id === user.id) item.mine.push(row.emoji);
        reactionMap.set(row.comment_id, item);
      }
      const commentsByPost = new Map();
      for (const row of comments.data || []) {
        const author = profileMap.get(row.author_id) || {};
        const reaction = reactionMap.get(row.id) || { counts: {}, mine: [] };
        const list = commentsByPost.get(row.post_id) || [];
        list.push({ id: row.id, authorId: row.author_id === user.id ? 'me' : row.author_id, authorName: author.full_name || author.username || 'Member', text: row.body, createdAt: new Date(row.created_at).getTime(), parentId: row.parent_id, pinned: !!row.pinned_at, reactions: reaction.counts, myReactions: reaction.mine });
        commentsByPost.set(row.post_id, list);
      }
      const postsByChannel = new Map();
      for (const row of posts.data || []) {
        const author = profileMap.get(row.author_id) || {};
        const list = postsByChannel.get(row.channel_id) || [];
        list.push({ id: row.id, authorId: row.author_id, authorName: author.full_name || author.username || 'Member', text: row.body, time: new Date(row.created_at).toLocaleString(), createdAt: new Date(row.created_at).getTime(), pinned: !!row.pinned_at, comments: commentsByPost.get(row.id) || [] });
        postsByChannel.set(row.channel_id, list);
      }
      return (channels.data || []).map(row => {
        const owner = profileMap.get(row.owner_id) || {}, membership = memberMap.get(row.id);
        const ownPosts = postsByChannel.get(row.id) || [];
        return { id: row.id, name: row.name, username: row.handle, about: row.description, avatarUrl: row.avatar_url, initials: (row.name || 'CH').slice(0, 2).toUpperCase(), tone: 'a3', ownerId: row.owner_id, owner: row.owner_id === user.id ? 'me' : row.owner_id, adminIds: membership?.role === 'admin' ? ['me'] : [], subscribed: !!membership, subscribers: subscriberCountMap.get(row.id) || 0, posts: ownPosts, ownerName: owner.full_name || owner.username || 'Member' };
      });
    },
    async createRemoteChannel({ name, handle, description = '' }) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const { data: channel, error } = await client.from('channels').insert({ owner_id: user.id, name, handle, description }).select('id').single();
      if (error) throw error;
      const { error: memberError } = await client.from('channel_members').insert({ channel_id: channel.id, user_id: user.id, role: 'owner' });
      if (memberError) {
        await client.from('channels').delete().eq('id', channel.id).eq('owner_id', user.id);
        throw memberError;
      }
      return channel.id;
    },
    async setChannelSubscription(channelId, subscribed) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const result = subscribed
        ? await client.from('channel_members').upsert({ channel_id: channelId, user_id: user.id, role: 'member' }, { onConflict: 'channel_id,user_id', ignoreDuplicates: true })
        : await client.from('channel_members').delete().eq('channel_id', channelId).eq('user_id', user.id);
      if (result.error) throw result.error;
    },
    async createChannelPost(channelId, body) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const value = String(body || '').trim();
      if (!value || value.length > 1200) throw new Error('Channel posts must contain 1–1200 characters.');
      const { data, error } = await client.from('channel_posts').insert({ channel_id: channelId, author_id: user.id, body: value }).select('id').single();
      if (error) throw error;
      return data;
    },
    async updateChannelPost(postId, body) {
      const value = String(body || '').trim();
      if (!value || value.length > 1200) throw new Error('Channel posts must contain 1–1200 characters.');
      const { data, error } = await client.from('channel_posts').update({ body: value, updated_at: new Date().toISOString() }).eq('id', postId).select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Post not found or permission denied.');
    },
    async setChannelPostPinned(postId, pinned) {
      const { data, error } = await client.from('channel_posts').update({ pinned_at: pinned ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq('id', postId).select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Post not found or permission denied.');
    },
    async deleteChannelPost(postId) {
      const { error } = await client.from('channel_posts').delete().eq('id', postId);
      if (error) throw error;
    },
    async createChannelComment(postId, body, parentId = null) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const value = String(body || '').trim();
      if (!value || value.length > 1000) throw new Error('Comments must contain 1–1000 characters.');
      const { error } = await client.from('channel_comments').insert({ post_id: postId, author_id: user.id, parent_id: parentId, body: value });
      if (error) throw error;
    },
    async updateChannelComment(commentId, body) {
      const value = String(body || '').trim();
      if (!value || value.length > 1000) throw new Error('Comments must contain 1–1000 characters.');
      const { data, error } = await client.from('channel_comments').update({ body: value, updated_at: new Date().toISOString() }).eq('id', commentId).select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Comment not found or permission denied.');
    },
    async setChannelCommentPinned(commentId, pinned) {
      const { data, error } = await client.from('channel_comments').update({ pinned_at: pinned ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq('id', commentId).select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Comment not found or permission denied.');
    },
    async deleteChannelComment(commentId) {
      const { error } = await client.from('channel_comments').delete().eq('id', commentId);
      if (error) throw error;
    },
    async setChannelCommentReaction(commentId, emoji, selected) {
      const allowed = ['👍', '❤️', '😂', '😮'];
      if (!commentId || !allowed.includes(emoji)) throw new Error('Invalid comment reaction.');
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const result = selected
        ? await client.from('channel_comment_reactions').delete().eq('comment_id', commentId).eq('user_id', user.id).eq('emoji', emoji)
        : await client.from('channel_comment_reactions').upsert({ comment_id: commentId, user_id: user.id, emoji }, { onConflict: 'comment_id,user_id,emoji', ignoreDuplicates: true });
      if (result.error) throw result.error;
    },
    startChannelsRealtime() {
      if (channelsRealtimeChannel) client.removeChannel(channelsRealtimeChannel);
      channelsRealtimeChannel = client.channel('linkedhub-channels');
      for (const table of ['channels', 'channel_members', 'channel_posts', 'channel_comments', 'channel_comment_reactions']) {
        channelsRealtimeChannel.on('postgres_changes', { event: '*', schema: 'public', table }, payload => announce({ status: 'channels-change', table, event: payload.eventType }));
      }
      channelsRealtimeChannel.subscribe(status => announce({ status: 'channels-realtime', state: status }));
      return channelsRealtimeChannel;
    },
    sendEmailOtp(email, metadata = {}, shouldCreateUser = true) {
      return client.auth.signInWithOtp({
        email: String(email || '').trim().toLowerCase(),
        options: { shouldCreateUser, data: metadata }
      });
    },
    verifyEmailOtp(email, token, type = 'signup') {
      return client.auth.verifyOtp({ email: String(email || '').trim().toLowerCase(), token: String(token || '').trim(), type });
    },
    signInWithPassword(email, password) {
      return client.auth.signInWithPassword({ email: String(email || '').trim().toLowerCase(), password: String(password || '') });
    },
    signUpWithPassword(email, password, metadata = {}) {
      return client.auth.signUp({ email: String(email || '').trim().toLowerCase(), password: String(password || ''), options: { data: metadata } });
    },
    resetAccountPassword(email) {
      return client.auth.resetPasswordForEmail(String(email || '').trim().toLowerCase(), { redirectTo: location.origin + location.pathname + '#reset-password' });
    },
    getSession: () => client.auth.getSession(),
    signOut: () => client.auth.signOut(),
    transferGroupOwnership(conversationId, newOwnerId) {
      if (!conversationId || !newOwnerId) return Promise.resolve({ data: null, error: new Error('A group and new owner are required.') });
      return client.rpc('transfer_conversation_ownership', {
        p_conversation_id: conversationId,
        p_new_owner_id: newOwnerId
      });
    },
    async listFollowedProfileIds() {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const { data, error } = await client.from('profile_follows')
        .select('following_id').eq('follower_id', user.id);
      if (error) throw error;
      return (data || []).map(row => row.following_id);
    },
    async loadPublicProfile(identifier) {
      const value = String(identifier || '').trim().replace(/^@/, '').toLowerCase();
      if (!value) throw new Error('A username or profile ID is required.');
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
      let query = client.from('profiles')
        .select('id,username,full_name,bio,avatar_url,banner_url,avatar_path,banner_path,avatar_position_x,avatar_position_y,avatar_zoom,banner_position_x,banner_position_y,banner_zoom,updated_at');
      query = uuid ? query.eq('id', value) : query.eq('username', value);
      const { data, error } = await query.maybeSingle();
      if (error) throw error;
      return data;
    },
    async getProfileFollowState(profileId) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      if (!profileId) throw new Error('A profile ID is required.');
      const [following, followers, outgoing] = await Promise.all([
        client.from('profile_follows').select('follower_id', { count: 'exact', head: true }).eq('follower_id', profileId),
        client.from('profile_follows').select('following_id', { count: 'exact', head: true }).eq('following_id', profileId),
        client.from('profile_follows').select('following_id').eq('follower_id', user.id).eq('following_id', profileId).maybeSingle()
      ]);
      const failure = following.error || followers.error || outgoing.error;
      if (failure) throw failure;
      return { followingCount: following.count || 0, followerCount: followers.count || 0, isFollowing: !!outgoing.data, isSelf: user.id === profileId };
    },
    async followProfile(profileId) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      if (!profileId || user.id === profileId) throw new Error('You cannot follow your own profile.');
      const { error } = await client.from('profile_follows')
        .upsert({ follower_id: user.id, following_id: profileId }, { onConflict: 'follower_id,following_id', ignoreDuplicates: true });
      if (error) throw error;
      return this.getProfileFollowState(profileId);
    },
    async unfollowProfile(profileId) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      if (!profileId || user.id === profileId) throw new Error('Invalid profile to unfollow.');
      const { error } = await client.from('profile_follows').delete()
        .eq('follower_id', user.id).eq('following_id', profileId);
      if (error) throw error;
      return this.getProfileFollowState(profileId);
    },
    async loadFeedPosts() {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const [posts, likes, comments, reposts] = await Promise.all([
        client.from('feed_posts').select('id,author_id,body,created_at,media_path,media_name,media_type,media_kind,profiles!feed_posts_author_id_fkey(id,username,full_name,avatar_url)').order('created_at', { ascending: false }).limit(100),
        client.from('feed_post_likes').select('post_id,user_id'),
        client.from('feed_post_comments').select('id,post_id,author_id,body,created_at,profiles!feed_post_comments_author_id_fkey(id,username,full_name)'),
        client.from('feed_post_reposts').select('post_id,user_id')
      ]);
      const failure = posts.error || likes.error || comments.error || reposts.error;
      if (failure) throw failure;
      const likesByPost = new Map(), repostsByPost = new Map(), commentsByPost = new Map();
      for (const row of likes.data || []) { const list=likesByPost.get(row.post_id)||[];list.push(row.user_id);likesByPost.set(row.post_id,list); }
      for (const row of reposts.data || []) { const list=repostsByPost.get(row.post_id)||[];list.push(row.user_id);repostsByPost.set(row.post_id,list); }
      for (const row of comments.data || []) { const list=commentsByPost.get(row.post_id)||[];list.push({id:row.id,authorId:row.author_id,author:row.profiles?.full_name||'Member',text:row.body,createdAt:new Date(row.created_at).getTime()});commentsByPost.set(row.post_id,list); }
      return (posts.data || []).map(row => {
        const author=row.profiles||{}, mine=row.author_id===user.id, postLikes=likesByPost.get(row.id)||[], postReposts=repostsByPost.get(row.id)||[];
        const mediaUrl=row.media_path?client.storage.from('feed-media').getPublicUrl(row.media_path).data.publicUrl:null;
        return {id:row.id,ownerId:mine?'me':row.author_id,authorId:row.author_id,text:row.body,createdAt:new Date(row.created_at).getTime(),comments:commentsByPost.get(row.id)||[],likes:postLikes.length,reposts:postReposts.length,likedByMe:postLikes.includes(user.id),repostedByMe:postReposts.includes(user.id),mediaPath:row.media_path||null,mediaUrl,mediaName:row.media_name||null,mediaType:row.media_type||null,mediaKind:row.media_kind||null,author:{id:row.author_id,name:author.full_name||'Member',username:author.username||'member',avatarUrl:author.avatar_url||null}};
      });
    },
    async createFeedPost(body, file = null) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user=sessionData.session?.user;
      if(!user) throw new Error('Your session has expired. Please sign in again.');
      const value=String(body||'').trim();
      if(value.length>2000) throw new Error('Posts can contain up to 2000 characters.');
      const allowed={'image/jpeg':['image','jpg'],'image/png':['image','png'],'image/webp':['image','webp'],'image/gif':['image','gif'],'video/mp4':['video','mp4'],'video/webm':['video','webm'],'audio/mpeg':['audio','mp3'],'audio/mp4':['audio','m4a'],'audio/ogg':['audio','ogg'],'audio/wav':['audio','wav']};
      if(!value&&!file) throw new Error('Write something or attach a photo, video, or audio file.');
      if(file&&(!allowed[file.type]||file.size>100*1024*1024)) throw new Error('Choose JPG, PNG, WebP, GIF, MP4, WebM, MP3, M4A, OGG or WAV media under 100 MB.');
      let mediaPath=null,mediaKind=null,mediaType=null;
      if(file){
        mediaKind=allowed[file.type][0];mediaType=file.type;
        const ext=allowed[file.type][1],suffix=typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2,12);
        const basePath=()=>user.id+'/'+suffix+'.'+ext;
        const resumable=file.size>RESUMABLE_THRESHOLD?resumablePath('feed-media',user.id,file,basePath):null;
        mediaPath=resumable?.path||basePath();
        const uploaded=await uploadStorageObject('feed-media',mediaPath,file,resumable?.key);
        mediaPath=uploaded.path;
      }
      try {
        const { data, error }=await client.from('feed_posts').insert({author_id:user.id,body:value||'',media_path:mediaPath,media_name:file?.name||null,media_type:mediaType,media_kind:mediaKind}).select('id,author_id,body,created_at,media_path,media_name,media_type,media_kind').single();
        if(error) throw error;
        return data;
      } catch(error) {
        if(mediaPath) await client.storage.from('feed-media').remove([mediaPath]).catch(()=>{});
        throw error;
      }
    },
    async updateFeedPost(postId, body) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const value = String(body || '').trim();
      if (value.length > 2000) throw new Error('Posts can contain up to 2000 characters.');
      const { data, error } = await client.from('feed_posts')
        .update({ body: value })
        .eq('id', postId)
        .eq('author_id', user.id)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('This post no longer exists or you do not own it.');
      return data;
    },
    async deleteFeedPost(postId) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if(sessionError) throw sessionError;
      const user=sessionData.session?.user;
      if(!user) throw new Error('Your session has expired. Please sign in again.');
      const {data:post,error:readError}=await client.from('feed_posts').select('id,media_path').eq('id',postId).maybeSingle();
      if(readError) throw readError;
      if(!post) throw new Error('This post no longer exists or you do not own it.');
      const { error }=await client.from('feed_posts').delete().eq('id',postId);
      if(error) throw error;
      if(post.media_path&&post.media_path.startsWith(user.id+'/')){
        const {error:removeError}=await client.storage.from('feed-media').remove([post.media_path]);
        if(removeError) console.warn('Feed media cleanup failed:',removeError);
      }
    },
    async setFeedLike(postId, liked) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if(sessionError) throw sessionError;
      const user=sessionData.session?.user;
      if(!user) throw new Error('Your session has expired. Please sign in again.');
      const result=liked
        ? await client.from('feed_post_likes').upsert({post_id:postId,user_id:user.id},{onConflict:'post_id,user_id',ignoreDuplicates:true})
        : await client.from('feed_post_likes').delete().eq('post_id',postId).eq('user_id',user.id);
      if(result.error) throw result.error;
    },
    async setFeedRepost(postId, reposted) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if(sessionError) throw sessionError;
      const user=sessionData.session?.user;
      if(!user) throw new Error('Your session has expired. Please sign in again.');
      const result=reposted
        ? await client.from('feed_post_reposts').upsert({post_id:postId,user_id:user.id},{onConflict:'post_id,user_id',ignoreDuplicates:true})
        : await client.from('feed_post_reposts').delete().eq('post_id',postId).eq('user_id',user.id);
      if(result.error) throw result.error;
    },
    async addFeedComment(postId, body) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if(sessionError) throw sessionError;
      const user=sessionData.session?.user;
      if(!user) throw new Error('Your session has expired. Please sign in again.');
      const value=String(body||'').trim();
      if(!value||value.length>500) throw new Error('Comments must contain 1–500 characters.');
      const { error }=await client.from('feed_post_comments').insert({post_id:postId,author_id:user.id,body:value});
      if(error) throw error;
    },
    async openDirectConversation(otherUserId) {
      if (!otherUserId) throw new Error('Choose another LinkedHub member.');
      const { data, error } = await client.rpc('open_direct_conversation', {
        p_other_user_id: otherUserId
      });
      if (error) throw error;
      const conversation = Array.isArray(data) ? data[0] : data;
      if (!conversation?.id) throw new Error('Could not create or find the direct conversation.');
      return conversation;
    },
    async listDirectConversations() {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const { data: mine, error: mineError } = await client.from('conversation_members')
        .select('conversation_id').eq('user_id', user.id);
      if (mineError) throw mineError;
      const ids = [...new Set((mine || []).map(row => row.conversation_id))];
      if (!ids.length) return [];
      const [conversationsResult, membersResult, messagesResult] = await Promise.all([
        client.from('conversations').select('id,is_group,created_at,title')
          .eq('is_group', false).in('id', ids).order('created_at', { ascending: false }),
        client.from('conversation_members').select('conversation_id,user_id')
          .in('conversation_id', ids).neq('user_id', user.id),
        client.from('messages').select('id,conversation_id,sender_id,content,created_at,message_type')
          .in('conversation_id', ids).order('created_at', { ascending: false }).limit(250)
      ]);
      if (conversationsResult.error) throw conversationsResult.error;
      if (membersResult.error) throw membersResult.error;
      if (messagesResult.error) throw messagesResult.error;
      const peerIds = [...new Set((membersResult.data || []).map(row => row.user_id))];
      const { data: profiles, error: profilesError } = peerIds.length
        ? await client.from('profiles').select('id,username,full_name,avatar_url').in('id', peerIds)
        : { data: [], error: null };
      if (profilesError) throw profilesError;
      const profileById = new Map((profiles || []).map(row => [row.id, row]));
      const peerByConversation = new Map((membersResult.data || []).map(row => [row.conversation_id, row.user_id]));
      const latestByConversation = new Map();
      for (const row of messagesResult.data || []) {
        if (!latestByConversation.has(row.conversation_id)) latestByConversation.set(row.conversation_id, row);
      }
      return (conversationsResult.data || []).flatMap(conversation => {
        const peerId = peerByConversation.get(conversation.id);
        const peer = profileById.get(peerId);
        if (!peer) return [];
        const last = latestByConversation.get(conversation.id);
        return [{
          conversationId: conversation.id,
          peer: {
            id: peer.id, username: peer.username || 'member',
            name: peer.full_name || peer.username || 'Member',
            avatarUrl: peer.avatar_url || null
          },
          lastMessage: last?.content || '',
          lastAt: last?.created_at || conversation.created_at,
          lastSenderId: last?.sender_id || null
        }];
      });
    },
    async createRemoteGroup(title, memberIds = []) {
      const value = String(title || '').trim();
      if (!value || value.length > 48) throw new Error('Group name must contain 1–48 characters.');
      const ids = [...new Set((Array.isArray(memberIds) ? memberIds : []).filter(id => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)))];
      const { data, error } = await client.rpc('create_group_conversation', { p_title: value, p_member_ids: ids });
      if (error) throw error;
      const conversationId = Array.isArray(data) ? data[0] : data;
      if (typeof conversationId !== 'string') throw new Error('The group was not created successfully.');
      return { id: conversationId, title: value };
    },
    async listRemoteGroups() {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const { data: mine, error: mineError } = await client.from('conversation_members')
        .select('conversation_id').eq('user_id', user.id);
      if (mineError) throw mineError;
      const ids = [...new Set((mine || []).map(row => row.conversation_id))];
      if (!ids.length) return [];
      const { data: conversations, error: conversationsError } = await client.from('conversations')
        .select('id,title,description,avatar_url,created_by,created_at')
        .eq('is_group', true).in('id', ids).order('created_at', { ascending: false });
      if (conversationsError) throw conversationsError;
      const groupIds = (conversations || []).map(row => row.id);
      if (!groupIds.length) return [];
      const { data: members, error: membersError } = await client.from('conversation_members')
        .select('conversation_id,user_id,role,joined_at').in('conversation_id', groupIds);
      if (membersError) throw membersError;
      const [inviteResult, requestResult] = await Promise.all([
        client.from('group_invites').select('id,conversation_id,token,created_at,expires_at,revoked_at,created_by').in('conversation_id', groupIds),
        client.from('group_join_requests').select('id,conversation_id,user_id,status,created_at,decided_at').in('conversation_id', groupIds)
      ]);
      if (inviteResult.error) throw inviteResult.error;
      if (requestResult.error) throw requestResult.error;
      const { data: settingsRows, error: settingsError } = await client.from('conversation_group_settings')
        .select('conversation_id,send_messages,send_media,add_members,change_info,admin_permissions,moderation_settings')
        .in('conversation_id', groupIds);
      if (settingsError) throw settingsError;
      const settingsById = new Map((settingsRows || []).map(row => [row.conversation_id, row]));
      const userIds = [...new Set([...(members || []).map(row => row.user_id), ...(requestResult.data || []).map(row => row.user_id)])];
      const { data: profiles, error: profilesError } = userIds.length
        ? await client.from('profiles').select('id,username,full_name,avatar_url').in('id', userIds)
        : { data: [], error: null };
      if (profilesError) throw profilesError;
      const byId = new Map((profiles || []).map(row => [row.id, row]));
      return (conversations || []).map(conversation => {
        const settings = settingsById.get(conversation.id) || {};
        return ({
        conversationId: conversation.id, title: conversation.title || 'Group',
        description: conversation.description || '', avatarUrl: conversation.avatar_url || null,
        permissions: { sendMessages: settings.send_messages !== false, sendMedia: settings.send_media !== false,
          addMembers: settings.add_members !== false, changeInfo: settings.change_info !== false },
        adminPermissions: settings.admin_permissions || { manageMembers: true, manageReports: true, manageSettings: true, manageAnnouncements: true },
        moderationSettings: settings.moderation_settings || { slow_mode_seconds: 0, anti_spam: true, rules: '', welcome_message: '', banned_user_ids: [] },
        ownerId: conversation.created_by, createdAt: conversation.created_at, currentUserId: user.id,
        inviteLinks: (inviteResult.data || []).filter(row => row.conversation_id === conversation.id).map(row => ({
          id: row.id, token: row.token, active: !row.revoked_at && (!row.expires_at || Date.parse(row.expires_at) > Date.now()),
          createdAt: Date.parse(row.created_at) || Date.now(), createdBy: row.created_by,
          expiresAt: row.expires_at, revokedAt: row.revoked_at
        })),
        joinRequests: (requestResult.data || []).filter(row => row.conversation_id === conversation.id).map(row => {
          const profile = byId.get(row.user_id) || {};
          return { id: row.id, userId: row.user_id === user.id ? 'me' : row.user_id,
            name: profile.full_name || profile.username || 'New member', status: row.status,
            createdAt: Date.parse(row.created_at) || Date.now(), decidedAt: row.decided_at ? Date.parse(row.decided_at) : null };
        }),
        members: (members || []).filter(row => row.conversation_id === conversation.id).map(row => {
          const profile = byId.get(row.user_id) || {};
          return { id: row.user_id, role: row.role, joinedAt: row.joined_at,
            name: profile.full_name || profile.username || 'Member',
            username: profile.username || 'member', avatarUrl: profile.avatar_url || null };
        })
      });});
    },
    async updateGroupSettings(conversationId, permissions, adminPermissions, moderationSettings) {
      if (!conversationId) throw new Error('A group is required.');
      const p = permissions || {};
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session?.user) throw new Error('Your session has expired. Please sign in again.');
      const row = {
        conversation_id: conversationId,
        send_messages: p.sendMessages !== false,
        send_media: p.sendMedia !== false,
        add_members: p.addMembers !== false,
        change_info: p.changeInfo !== false
      };
      if (adminPermissions && typeof adminPermissions === 'object') row.admin_permissions = adminPermissions;
      if (moderationSettings && typeof moderationSettings === 'object') row.moderation_settings = moderationSettings;
      const { error } = await client.from('conversation_group_settings').upsert(row, { onConflict: 'conversation_id' });
      if (error) throw error;
    },
    async listRemoteGroupTopics(conversationId) {
      if (!conversationId) return [];
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const { data: topics, error: topicError } = await client.from('group_topics')
        .select('id,conversation_id,created_by,name,description,pinned,archived,created_at,updated_at')
        .eq('conversation_id', conversationId).order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(200);
      if (topicError) throw topicError;
      const topicIds = (topics || []).map(row => row.id);
      if (!topicIds.length) return [];
      const { data: messages, error: messageError } = await client.from('group_topic_messages')
        .select('id,topic_id,conversation_id,sender_id,parent_id,content,created_at,edited_at,pinned_at')
        .in('topic_id', topicIds).order('created_at', { ascending: true }).limit(2000);
      if (messageError) throw messageError;
      const messageIds = (messages || []).map(row => row.id);
      const { data: reactions, error: reactionError } = messageIds.length
        ? await client.from('group_topic_reactions').select('message_id,user_id,emoji').in('message_id', messageIds)
        : { data: [], error: null };
      if (reactionError) throw reactionError;
      const authorIds = [...new Set((messages || []).map(row => row.sender_id))];
      const { data: profiles, error: profileError } = authorIds.length
        ? await client.from('profiles').select('id,full_name,username').in('id', authorIds)
        : { data: [], error: null };
      if (profileError) throw profileError;
      const profileById = new Map((profiles || []).map(row => [row.id, row]));
      const reactionsByMessage = new Map();
      for (const row of reactions || []) {
        const current = reactionsByMessage.get(row.message_id) || {};
        const users = current[row.emoji] || [];
        users.push(row.user_id === user.id ? 'me' : row.user_id);
        current[row.emoji] = users;
        reactionsByMessage.set(row.message_id, current);
      }
      const messagesByTopic = new Map();
      for (const row of messages || []) {
        const profile = profileById.get(row.sender_id) || {};
        const list = messagesByTopic.get(row.topic_id) || [];
        list.push({
          id: row.id, parentId: row.parent_id, authorId: row.sender_id === user.id ? 'me' : row.sender_id,
          author: profile.full_name || profile.username || 'Member', text: row.content,
          createdAt: Date.parse(row.created_at) || Date.now(), editedAt: row.edited_at ? Date.parse(row.edited_at) : null,
          pinned: !!row.pinned_at, reactions: reactionsByMessage.get(row.id) || {}
        });
        messagesByTopic.set(row.topic_id, list);
      }
      return (topics || []).map(row => ({
        id: row.id, name: row.name, description: row.description || '',
        createdAt: Date.parse(row.created_at) || Date.now(), lastReadAt: 0,
        pinned: !!row.pinned, archived: !!row.archived, messages: messagesByTopic.get(row.id) || []
      }));
    },
    async createRemoteGroupTopic(conversationId, name, description = '') {
      const topicName = String(name || '').trim();
      const about = String(description || '').trim();
      if (!conversationId || !topicName || topicName.length > 64 || about.length > 140) throw new Error('Topic name or description is invalid.');
      const { data, error } = await client.from('group_topics').insert({
        conversation_id: conversationId, name: topicName, description: about
      }).select('id,conversation_id,name,description,pinned,archived,created_at').single();
      if (error) throw error;
      return data;
    },
    async updateRemoteGroupTopic(topicId, changes) {
      if (!topicId || !changes || typeof changes !== 'object') throw new Error('Invalid topic update.');
      const patch = {};
      for (const key of ['name','description','pinned','archived']) if (Object.prototype.hasOwnProperty.call(changes,key)) patch[key] = changes[key];
      if (!Object.keys(patch).length) return;
      patch.updated_at = new Date().toISOString();
      const { error } = await client.from('group_topics').update(patch).eq('id', topicId);
      if (error) throw error;
    },
    async createRemoteGroupTopicMessage(conversationId, topicId, content, parentId = null) {
      const body = String(content || '').trim();
      if (!conversationId || !topicId || !body || body.length > 4000) throw new Error('Topic message must contain 1–4000 characters.');
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const { data, error } = await client.from('group_topic_messages').insert({
        conversation_id: conversationId, topic_id: topicId, sender_id: user.id,
        parent_id: parentId || null, content: body
      }).select('id,topic_id,conversation_id,sender_id,parent_id,content,created_at,edited_at,pinned_at').single();
      if (error) throw error;
      return data;
    },
    async updateRemoteGroupTopicMessage(messageId, content) {
      const body = String(content || '').trim();
      if (!messageId || !body || body.length > 4000) throw new Error('Topic message must contain 1–4000 characters.');
      const { error } = await client.from('group_topic_messages').update({ content: body, edited_at: new Date().toISOString() }).eq('id', messageId);
      if (error) throw error;
    },
    async deleteRemoteGroupTopicMessage(messageId) {
      if (!messageId) throw new Error('A topic message is required.');
      const { error } = await client.from('group_topic_messages').delete().eq('id', messageId);
      if (error) throw error;
    },
    async setRemoteGroupTopicMessagePinned(messageId, pinned) {
      if (!messageId) throw new Error('A topic message is required.');
      const { error } = await client.rpc('set_group_topic_message_pin', {
        p_message_id: messageId, p_pinned: !!pinned
      });
      if (error) throw error;
    },
    async toggleRemoteGroupTopicReaction(messageId, emoji) {
      if (!messageId || !['👍','❤️','😂','😮'].includes(emoji)) throw new Error('Invalid topic reaction.');
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const userId = sessionData.session?.user?.id;
      if (!userId) throw new Error('Your session has expired. Please sign in again.');
      const { data: existing, error: readError } = await client.from('group_topic_reactions')
        .select('message_id').eq('message_id', messageId).eq('user_id', userId).eq('emoji', emoji).maybeSingle();
      if (readError) throw readError;
      const result = existing
        ? await client.from('group_topic_reactions').delete().eq('message_id', messageId).eq('user_id', userId).eq('emoji', emoji)
        : await client.from('group_topic_reactions').insert({ message_id: messageId, user_id: userId, emoji });
      if (result.error) throw result.error;
      return !existing;
    },
    async updateGroupModerationSettings(conversationId, settings) {
      if (!conversationId || !settings || typeof settings !== 'object') throw new Error('Invalid group moderation settings.');
      const { error } = await client.rpc('update_group_moderation_settings', {
        p_conversation_id: conversationId, p_settings: settings
      });
      if (error) throw error;
    },
    async setGroupMemberBan(conversationId, userId, banned) {
      if (!conversationId || !userId) throw new Error('A group and member are required.');
      const { error } = await client.rpc('set_group_member_ban', {
        p_conversation_id: conversationId, p_user_id: userId, p_banned: !!banned
      });
      if (error) throw error;
    },
    async setGroupMemberRestriction(conversationId, userId, untilMs = null, reason = 'Temporary mute') {
      if (!conversationId || !userId) throw new Error('A group and member are required.');
      const { error } = await client.rpc('set_group_member_restriction', {
        p_conversation_id: conversationId, p_user_id: userId,
        p_until_ms: untilMs == null ? null : Number(untilMs), p_reason: String(reason || 'Temporary mute')
      });
      if (error) throw error;
    },
    async createGroupReport(conversationId, topicId, messageId, targetUserId, reason = 'Member report') {
      if (!conversationId || !topicId || !messageId) throw new Error('Report is missing group or message details.');
      const row = { conversation_id: conversationId, topic_id: String(topicId), message_id: String(messageId),
        target_user_id: targetUserId && targetUserId !== 'me' ? targetUserId : null, reason: String(reason || 'Member report').slice(0,500) };
      const { data, error } = await client.from('group_reports').insert(row)
        .select('id,conversation_id,topic_id,message_id,target_user_id,reporter_id,reason,status,created_at').single();
      if (error) throw error;
      return data;
    },
    async listGroupReports(conversationId) {
      if (!conversationId) return [];
      const { data, error } = await client.from('group_reports').select('id,conversation_id,topic_id,message_id,target_user_id,reporter_id,reason,status,created_at,resolved_at,resolved_by')
        .eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(200);
      if (error) throw error;
      return data || [];
    },
    async resolveGroupReport(reportId) {
      if (!reportId) throw new Error('A report is required.');
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const userId = sessionData.session?.user?.id;
      if (!userId) throw new Error('Your session has expired. Please sign in again.');
      const { error } = await client.from('group_reports').update({ status: 'resolved', resolved_at: new Date().toISOString(), resolved_by: userId })
        .eq('id', reportId);
      if (error) throw error;
    },
    async loadGroupAnnouncements(conversationId) {
      if (!conversationId) return [];
      const { error: publishError } = await client.rpc('publish_due_group_announcements', { p_conversation_id: conversationId });
      if (publishError) throw publishError;
      const { data, error } = await client.from('group_announcements')
        .select('id,conversation_id,author_id,body,scheduled_for,published_at,cancelled_at,created_at')
        .eq('conversation_id', conversationId).is('cancelled_at', null)
        .order('created_at', { ascending: false }).limit(200);
      if (error) throw error;
      return data || [];
    },
    async createGroupAnnouncement(conversationId, body, scheduledFor = null) {
      const text = String(body || '').trim();
      if (!conversationId || !text || text.length > 2000) throw new Error('Announcement must contain 1–2000 characters.');
      const schedule = scheduledFor ? new Date(scheduledFor) : null;
      if (schedule && (!Number.isFinite(schedule.getTime()) || schedule.getTime() <= Date.now())) throw new Error('Choose a future schedule time.');
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const userId = sessionData.session?.user?.id;
      if (!userId) throw new Error('Your session has expired. Please sign in again.');
      const row = { conversation_id: conversationId, author_id: userId, body: text,
        scheduled_for: schedule ? schedule.toISOString() : null,
        published_at: schedule ? null : new Date().toISOString() };
      const { data, error } = await client.from('group_announcements').insert(row)
        .select('id,conversation_id,author_id,body,scheduled_for,published_at,created_at').single();
      if (error) throw error;
      return data;
    },
    async cancelGroupAnnouncement(announcementId) {
      if (!announcementId) throw new Error('An announcement is required.');
      const { error } = await client.from('group_announcements').update({
        published_at: null, scheduled_for: null, cancelled_at: new Date().toISOString(), updated_at: new Date().toISOString()
      }).eq('id', announcementId);
      if (error) throw error;
    },
    async createRemoteGroupInvite(conversationId, expiresAt = null, useLimit = null) {
      const { data, error } = await client.rpc('create_group_invite', {
        p_conversation_id: conversationId, p_expires_at: expiresAt, p_use_limit: useLimit
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.invite_token) throw new Error('The invite link was not created.');
      return { id: row.invite_id, token: row.invite_token, expiresAt: row.expires_at || null };
    },
    async revokeRemoteGroupInvite(inviteId) {
      const { data, error } = await client.rpc('revoke_group_invite', { p_invite_id: inviteId });
      if (error) throw error;
      if (data !== true) throw new Error('The invite could not be revoked.');
    },
    async requestRemoteGroupJoin(token) {
      const { data, error } = await client.rpc('request_group_join', { p_invite_token: token });
      if (error) throw error;
      return data;
    },
    async reviewRemoteGroupJoinRequest(requestId, approve) {
      const { data, error } = await client.rpc('review_group_join_request', {
        p_request_id: requestId, p_approve: !!approve
      });
      if (error) throw error;
      if (data !== true) throw new Error('The join request could not be updated.');
    },
    async addConversationMember(conversationId, userId) {
      if (!conversationId || !userId) throw new Error('A group and member are required.');
      const { error } = await client.from('conversation_members').insert({ conversation_id: conversationId, user_id: userId, role: 'member' });
      if (error) throw error;
    },
    async removeConversationMember(conversationId, userId) {
      if (!conversationId || !userId) throw new Error('A group and member are required.');
      const { error } = await client.from('conversation_members').delete()
        .eq('conversation_id', conversationId).eq('user_id', userId);
      if (error) throw error;
    },
    async setConversationMemberRole(conversationId, userId, role) {
      if (!conversationId || !userId || !['admin','member'].includes(role)) throw new Error('Invalid group role change.');
      const { error } = await client.from('conversation_members').update({ role })
        .eq('conversation_id', conversationId).eq('user_id', userId);
      if (error) throw error;
    },
    async leaveRemoteGroup(conversationId) {
      if (!conversationId) throw new Error('A group is required.');
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const { error } = await client.from('conversation_members').delete()
        .eq('conversation_id', conversationId).eq('user_id', user.id);
      if (error) throw error;
    },
    async loadDirectMessages(conversationId) {
      if (!conversationId) throw new Error('A conversation is required.');
      const { data, error } = await client.from('messages')
        .select('id,conversation_id,sender_id,content,created_at,edited_at,reply_to_id,message_type,pinned_at,attachment_path,attachment_name,attachment_mime,attachment_size')
        .eq('conversation_id', conversationId).order('created_at', { ascending: true }).limit(500);
      if (error) throw error;
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const userId = sessionData.session?.user?.id;
      if (!userId) throw new Error('Your session has expired. Please sign in again.');
      const rows = data || [];
      const { data: reactionRows, error: reactionsError } = rows.length
        ? await client.from('message_reactions').select('message_id,user_id,emoji').in('message_id', rows.map(row => row.id))
        : { data: [], error: null };
      if (reactionsError) throw reactionsError;
      const reactionsByMessage = new Map();
      for (const reaction of reactionRows || []) {
        const entry = reactionsByMessage.get(reaction.message_id) || { counts: {}, mine: [] };
        entry.counts[reaction.emoji] = (entry.counts[reaction.emoji] || 0) + 1;
        if (reaction.user_id === userId) entry.mine.push(reaction.emoji);
        reactionsByMessage.set(reaction.message_id, entry);
      }
      const incomingIds = rows.filter(row => row.sender_id !== userId).map(row => row.id);
      const outgoingIds = rows.filter(row => row.sender_id === userId).map(row => row.id);
      if (incomingIds.length) {
        const receipts = incomingIds.map(message_id => ({ message_id, user_id: userId }));
        const { error: receiptError } = await client.from('message_receipts')
          .upsert(receipts, { onConflict: 'message_id,user_id', ignoreDuplicates: true });
        if (receiptError) console.warn('Could not mark incoming messages as read:', receiptError);
      }
      let readMessageIds = new Set();
      if (outgoingIds.length) {
        const { data: receipts, error: receiptError } = await client.from('message_receipts')
          .select('message_id,user_id').in('message_id', outgoingIds).neq('user_id', userId);
        if (receiptError) console.warn('Could not load message read receipts:', receiptError);
        else readMessageIds = new Set((receipts || []).map(receipt => receipt.message_id));
      }
      return Promise.all(rows.map(async row => {
        let attachmentUrl = null;
        if (row.attachment_path) {
          const { data: signed, error: signedError } = await client.storage.from('chat-attachments').createSignedUrl(row.attachment_path, 3600);
          if (!signedError) attachmentUrl = signed?.signedUrl || null;
        }
        return {
          id: row.id, remoteId: row.id, senderId: row.sender_id,
          from: row.sender_id === userId ? 'me' : 'them',
          text: row.content, time: new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          createdAt: new Date(row.created_at).getTime(), editedAt: row.edited_at,
          replyTo: row.reply_to_id, type: row.message_type, pinned: !!row.pinned_at,
          reactions: reactionsByMessage.get(row.id)?.counts || {}, myReactions: reactionsByMessage.get(row.id)?.mine || [],
          attachmentPath: row.attachment_path || null, remoteMediaUrl: attachmentUrl, mediaKind: row.attachment_mime?.startsWith('video/') ? 'video' : 'image',
          mediaName: row.attachment_name || 'Attachment', mediaSize: Number(row.attachment_size) || 0,
          deliveryStatus: row.sender_id === userId ? (readMessageIds.has(row.id) ? 'read' : 'sent') : 'read'
        };
      }));
    },
    async sendDirectMessage(conversationId, body, replyToId = null) {
      const value = String(body || '').trim();
      if (!conversationId || !value || value.length > 5000) throw new Error('Messages must contain 1–5000 characters.');
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const row = { conversation_id: conversationId, sender_id: user.id, content: value, message_type: 'text' };
      if (replyToId) row.reply_to_id = replyToId;
      const { data, error } = await client.from('messages').insert(row)
        .select('id,conversation_id,sender_id,content,created_at,edited_at,reply_to_id,message_type,pinned_at').single();
      if (error) throw error;
      return {
        id: data.id, remoteId: data.id, senderId: data.sender_id, from: 'me',
        text: data.content, time: new Date(data.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        createdAt: new Date(data.created_at).getTime(), replyTo: data.reply_to_id,
        type: data.message_type, pinned: !!data.pinned_at, reactions: {}, myReactions: []
      };
    },
    async updateDirectMessage(messageId, content) {
      const value = String(content || '').trim();
      if (!messageId || !value || value.length > 5000) throw new Error('Messages must contain 1–5000 characters.');
      const { data, error } = await client.from('messages').update({ content: value, edited_at: new Date().toISOString() })
        .eq('id', messageId).select('id,content,edited_at').single();
      if (error) throw error;
      return data;
    },
    async deleteDirectMessage(messageId) {
      if (!messageId) throw new Error('A message is required.');
      const { error } = await client.from('messages').delete().eq('id', messageId);
      if (error) throw error;
    },
    async setDirectMessageReaction(messageId, emoji, selected) {
      if (!messageId || !['👍','❤️','😂','😮'].includes(emoji)) throw new Error('Invalid message reaction.');
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const result = selected
        ? await client.from('message_reactions').upsert({ message_id: messageId, user_id: user.id, emoji }, { onConflict: 'message_id,user_id,emoji', ignoreDuplicates: true })
        : await client.from('message_reactions').delete().eq('message_id', messageId).eq('user_id', user.id).eq('emoji', emoji);
      if (result.error) throw result.error;
    },
    async setDirectMessagePinned(messageId, pinned) {
      if (!messageId) throw new Error('A message is required.');
      const { data, error } = await client.from('messages').update({ pinned_at: pinned ? new Date().toISOString() : null })
        .eq('id', messageId).select('id,pinned_at').single();
      if (error) throw error;
      return data;
    },
    async createDirectAttachmentUrl(path) {
      if (!path) return null;
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session?.user) throw new Error('Your session has expired. Please sign in again.');
      const { data, error } = await client.storage.from('chat-attachments').createSignedUrl(path, 3600);
      if (error) throw error;
      return data?.signedUrl || null;
    },
    async sendDirectAttachment(conversationId, file) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const allowed = ['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'];
      if (!file || !allowed.includes(file.type)) throw new Error('Choose a JPG, PNG, WebP, GIF, MP4, or WebM file.');
      if (file.size > 100 * 1024 * 1024) throw new Error('Chat attachments must be 100 MB or smaller.');
      if (!conversationId) throw new Error('A conversation is required.');
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,8) || 'bin';
      const basePath = () => conversationId + '/' + user.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2,10) + '.' + ext;
      const resumable = file.size > RESUMABLE_THRESHOLD ? resumablePath('chat-attachments', user.id + ':conversation:' + conversationId, file, basePath) : null;
      const path = resumable?.path || basePath();
      const uploaded = await uploadStorageObject('chat-attachments', path, file, resumable?.key);
      const label = file.type.startsWith('video/') ? 'Video' : 'Photo';
      const { data, error } = await client.from('messages').insert({
        conversation_id: conversationId, sender_id: user.id, content: label + ': ' + file.name,
        message_type: 'media', attachment_path: uploaded.path, attachment_name: file.name,
        attachment_mime: file.type, attachment_size: file.size
      }).select('id,conversation_id,sender_id,content,created_at,message_type,attachment_path,attachment_name,attachment_mime,attachment_size').single();
      if (error) {
        await client.storage.from('chat-attachments').remove([uploaded.path]).catch(() => {});
        throw error;
      }
      let signedUrl = null;
      try {
        signedUrl = await api.createDirectAttachmentUrl(uploaded.path);
      } catch (signedError) {
        console.warn('Attachment was saved but signed URL could not be created:', signedError);
      }
      return {
        id: data.id, remoteId: data.id, senderId: data.sender_id, from: 'me', text: data.content,
        time: new Date(data.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        createdAt: new Date(data.created_at).getTime(), type: 'media', attachmentPath: uploaded.path, remoteMediaUrl: signedUrl,
        mediaKind: file.type.startsWith('video/') ? 'video' : 'image', mediaName: file.name, mediaSize: file.size
      };
    },
    async subscribeDirectMessages(conversationId) {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      const user = data.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      if (directRealtimeChannel) await client.removeChannel(directRealtimeChannel);
      directRealtimeChannel = client.channel('linkedhub-dm-' + conversationId + '-' + user.id)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: 'conversation_id=eq.' + conversationId },
          payload => announce({ status: 'direct-message-change', conversationId, event: payload.eventType }))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'message_receipts' },
          payload => announce({ status: 'direct-message-change', conversationId, event: payload.eventType }))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' },
          payload => announce({ status: 'direct-message-change', conversationId, event: payload.eventType }))
        .subscribe(status => announce({ status: 'direct-message-realtime', conversationId, state: status }));
      return directRealtimeChannel;
    },
    async getMyStorageUsage() {
      const { data, error } = await client.rpc('get_my_storage_usage');
      if (error) throw error;
      return Array.isArray(data) ? data : [];
    },
    async loadProfile() {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const { data, error } = await client.from('profiles')
        .select('id,username,full_name,bio,avatar_url,banner_url,avatar_path,banner_path,avatar_position_x,avatar_position_y,avatar_zoom,banner_position_x,banner_position_y,banner_zoom,updated_at')
        .eq('id', user.id).single();
      if (error) throw error;
      return data;
    },
    async saveProfile(values = {}) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      const username = String(values.username || '').trim().toLowerCase();
      const full_name = String(values.full_name || '').trim();
      const bio = String(values.bio || '').trim();
      const number = (value, fallback, min, max) => {
        const n = Number(value);
        return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
      };
      if (!full_name || !/^[a-z0-9_]{3,24}$/.test(username) || bio.length > 160) {
        throw new Error('Check your name, username, and bio length.');
      }
      const { data, error } = await client.from('profiles')
        .update({
          username, full_name, bio,
          avatar_url: values.avatar_url ?? null,
          banner_url: values.banner_url ?? null,
          avatar_path: values.avatar_path ?? null,
          banner_path: values.banner_path ?? null,
          avatar_position_x: number(values.avatar_position_x, 50, 0, 100),
          avatar_position_y: number(values.avatar_position_y, 50, 0, 100),
          avatar_zoom: number(values.avatar_zoom, 100, 100, 200),
          banner_position_x: number(values.banner_position_x, 50, 0, 100),
          banner_position_y: number(values.banner_position_y, 50, 0, 100),
          banner_zoom: number(values.banner_zoom, 100, 100, 200),
          updated_at: new Date().toISOString()
        })
        .eq('id', user.id)
        .select('id,username,full_name,bio,avatar_url,banner_url,avatar_path,banner_path,avatar_position_x,avatar_position_y,avatar_zoom,banner_position_x,banner_position_y,banner_zoom,updated_at')
        .single();
      if (error) throw error;
      return data;
    },
    getProfileMediaUrl(path) {
      if (!path) return null;
      return client.storage.from('profile-media').getPublicUrl(String(path)).data.publicUrl;
    },
    async uploadProfileMedia(file, kind) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      if (!file || !['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)) throw new Error('Choose a JPG, PNG, WebP, or GIF image.');
      if (file.size > 25 * 1024 * 1024) throw new Error('Choose an image smaller than 25 MB.');
      if (!['avatar','banner'].includes(kind)) throw new Error('Invalid profile image type.');
      const ext = ({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'})[file.type];
      const basePath = () => user.id + '/' + kind + '/' + Date.now() + '-' + Math.random().toString(36).slice(2,10) + '.' + ext;
      const resumable = file.size > RESUMABLE_THRESHOLD ? resumablePath('profile-media', user.id + ':profile:' + kind, file, basePath) : null;
      const path = resumable?.path || basePath();
      const data = await uploadStorageObject('profile-media', path, file, resumable?.key);
      const publicResult = client.storage.from('profile-media').getPublicUrl(data.path);
      return { path: data.path, url: publicResult.data.publicUrl };
    },
    async deleteProfileMedia(path) {
      if (!path) return;
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const user = sessionData.session?.user;
      if (!user) throw new Error('Your session has expired. Please sign in again.');
      let objectPath = String(path);
      const publicPrefix = '/storage/v1/object/public/profile-media/';
      if (objectPath.includes(publicPrefix)) objectPath = decodeURIComponent(objectPath.split(publicPrefix).pop().split('?')[0]);
      if (!objectPath.startsWith(user.id + '/')) throw new Error('You can only remove your own profile media.');
      const { error } = await client.storage.from('profile-media').remove([objectPath]);
      if (error) throw error;
    },
    ensureProfile
  };
  window.LinkedHubSupabase = api;

  function showFatal(message) {
    let host = document.getElementById('linkedhub-auth-root');
    if (!host) { host = document.createElement('div'); host.id = 'linkedhub-auth-root'; document.body.append(host); }
    host.innerHTML = '<section class="lh-auth-card" role="alert"><h1>LinkedHub connection unavailable</h1><p></p><button type="button" onclick="location.reload()">Reload</button></section>';
    host.querySelector('p').textContent = message;
  }

  let appAuthCallback = null;
  let recoveryMounted = false;

  function mountPasswordRecovery() {
    if (recoveryMounted) return;
    recoveryMounted = true;
    const style = document.createElement('style');
    style.textContent = `
      #linkedhub-recovery-root{position:fixed;inset:0;z-index:100000;display:grid;place-items:center;padding:20px;background:rgba(9,18,34,.76);backdrop-filter:blur(12px);font-family:Inter,system-ui,sans-serif;color:#17243a}
      #linkedhub-recovery-root .lh-auth-card{width:min(100%,420px);background:#fff;border-radius:24px;padding:30px;box-shadow:0 24px 80px #0004}
      #linkedhub-recovery-root label{display:block;font-size:13px;font-weight:650;margin:13px 0 6px}
      #linkedhub-recovery-root input{box-sizing:border-box;width:100%;padding:13px 14px;border:1px solid #dbe3ef;border-radius:12px;font:inherit;color:#17243a;background:#fff}
      #linkedhub-recovery-root button{width:100%;border:0;border-radius:12px;padding:13px 16px;background:#2866d8;color:#fff;font:inherit;font-weight:700;margin-top:17px;cursor:pointer}
      #linkedhub-recovery-root button:disabled{opacity:.55}
      #linkedhub-recovery-error{min-height:20px;color:#b42318;font-size:13px;margin-top:10px}
    `;
    const root=document.createElement('div');
    root.id='linkedhub-recovery-root';
    root.innerHTML='<section class="lh-auth-card" role="dialog" aria-modal="true" aria-labelledby="lh-recovery-title"><h1 id="lh-recovery-title">Choose a new password</h1><p>Use at least 8 characters. Your password will be updated securely.</p><form id="lh-recovery-form"><label for="lh-recovery-password">New password</label><input id="lh-recovery-password" type="password" minlength="8" autocomplete="new-password" required><label for="lh-recovery-confirm">Confirm password</label><input id="lh-recovery-confirm" type="password" minlength="8" autocomplete="new-password" required><button type="submit">Update password</button><div id="lh-recovery-error" role="alert"></div></form></section>';
    document.head.append(style);document.body.append(root);
    const form=root.querySelector('#lh-recovery-form'),submit=form.querySelector('button'),error=root.querySelector('#lh-recovery-error');
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const password=root.querySelector('#lh-recovery-password').value;
      const confirm=root.querySelector('#lh-recovery-confirm').value;
      if(password.length<8){error.textContent='Use at least 8 characters.';return}
      if(password!==confirm){error.textContent='The passwords do not match.';return}
      submit.disabled=true;submit.textContent='Updating…';error.textContent='';
      try{
        const {data,error:updateError}=await client.auth.updateUser({password});
        if(updateError)throw updateError;
        if(!data.user)throw new Error('Password update returned no account.');
        await api.ensureProfile(data.user);
        await api.startFeedRealtime();
          await api.startChannelsRealtime();
        root.remove();style.remove();recoveryMounted=false;
        history.replaceState(history.state,'',location.pathname+location.search);
        if(appAuthCallback)appAuthCallback(data.user);
        announce({status:'password-updated'});
      }catch(err){error.textContent=err.message||'Could not update your password.';submit.disabled=false;submit.textContent='Update password'}
    });
    root.querySelector('#lh-recovery-password').focus();
  }

  client.auth.onAuthStateChange((event)=>{
    if(event==='PASSWORD_RECOVERY') mountPasswordRecovery();
    if(event==='SIGNED_OUT'){
      const feedChannel=feedRealtimeChannel;
      const directChannel=directRealtimeChannel;
      feedRealtimeChannel=null;
      directRealtimeChannel=null;
      if(feedChannel) client.removeChannel(feedChannel).catch(error=>console.warn('Feed realtime cleanup failed:',error));
      if(directChannel) client.removeChannel(directChannel).catch(error=>console.warn('Direct-message realtime cleanup failed:',error));
    }
  });

  function mountAuth(callback) {
    const style = document.createElement('style');
    style.textContent = '#linkedhub-auth-root{position:fixed;inset:0;z-index:99999;display:grid;place-items:center;overflow:auto;padding:24px 18px;background:radial-gradient(ellipse at 50% 0%,#e8f0ff 0,transparent 58%),#f5f7fb;font-family:Inter,system-ui,sans-serif;color:#17243a}#linkedhub-auth-root *{box-sizing:border-box}.lh-auth-card{width:min(100%,410px);padding:34px 32px 28px;background:#fff;border:1px solid #e7ecf4;border-radius:24px;box-shadow:0 24px 70px #1b315414}.lh-auth-brand{display:flex;align-items:center;gap:11px;margin-bottom:34px;font-size:20px;font-weight:800}.lh-auth-brand strong{color:#3978ef}.lh-auth-mark{display:grid;place-items:center;width:42px;height:42px;border-radius:14px;background:linear-gradient(145deg,#4d9cff,#6859e8);color:#fff;font-size:22px}.lh-auth-card h1{font-size:28px;letter-spacing:-1px;margin:0 0 7px}.lh-auth-subtitle{color:#77849a;font-size:13px;line-height:1.5;margin:0 0 22px}.lh-auth-card label{display:block;font-size:12px;font-weight:700;margin:14px 0 7px;color:#34445d}.lh-auth-card input{width:100%;min-height:49px;padding:13px 14px;border:1px solid #dce4ef;border-radius:12px;font:inherit;font-size:16px;color:#17243a;background:#fbfcfe;outline:none}.lh-auth-card input:focus{border-color:#4c82df;box-shadow:0 0 0 4px #2866d812}.lh-auth-card button{font:inherit;cursor:pointer}.lh-auth-primary{width:100%;min-height:49px;border:0;border-radius:12px;padding:13px 16px;background:linear-gradient(135deg,#3978ef,#285dcc);color:#fff;font-weight:750;margin-top:20px}.lh-auth-primary:disabled{opacity:.6;cursor:wait}.lh-auth-link{border:0;background:transparent;color:#315fbd;padding:4px 0;font-size:12px;font-weight:700}.lh-auth-switch{margin-top:17px;text-align:center;color:#748198;font-size:12px}.lh-auth-switch button{margin-left:4px}.lh-auth-error{margin-top:12px;color:#b42318;font-size:12px;line-height:1.45}.lh-auth-success{color:#16794b}.lh-auth-row{display:flex;justify-content:flex-end;margin-top:10px}.lh-auth-code{text-align:center;font-size:24px!important;font-weight:800!important;letter-spacing:10px!important}@media(max-width:520px){#linkedhub-auth-root{display:block;min-height:100dvh;padding:0;background:#fff}.lh-auth-card{width:100%;min-height:100dvh;border:0;border-radius:0;box-shadow:none;padding:max(38px,env(safe-area-inset-top)) 26px max(30px,env(safe-area-inset-bottom));display:flex;flex-direction:column;justify-content:center}}';
    document.head.append(style);
    const root = document.createElement('div'); root.id = 'linkedhub-auth-root';
    root.innerHTML = '<main class="lh-auth-card" aria-labelledby="lh-auth-title"><div class="lh-auth-brand"><span class="lh-auth-mark" aria-hidden="true">L</span><span>Linked<strong>Hub</strong></span></div><h1 id="lh-auth-title">Welcome back</h1><p id="lh-auth-subtitle" class="lh-auth-subtitle">Log in to continue to LinkedHub.</p><form id="lh-auth-form" novalidate><div id="lh-auth-name-fields" hidden><label for="lh-auth-name">Full name</label><input id="lh-auth-name" autocomplete="name" maxlength="80" placeholder="Your name"><label for="lh-auth-username">Username</label><input id="lh-auth-username" autocomplete="username" maxlength="24" placeholder="3–24 letters, numbers or _"></div><label for="lh-auth-email">Email address</label><input id="lh-auth-email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"><div id="lh-auth-password-wrap"><label for="lh-auth-password">Password</label><input id="lh-auth-password" type="password" autocomplete="current-password" minlength="8" placeholder="Your password"></div><div id="lh-auth-code-wrap" hidden><label for="lh-auth-code">Six-digit verification code</label><input id="lh-auth-code" class="lh-auth-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="000000"></div><div class="lh-auth-row" id="lh-auth-forgot-row"><button class="lh-auth-link" id="lh-auth-forgot" type="button">Forgot password?</button></div><button class="lh-auth-primary" id="lh-auth-submit" type="submit">Log in</button><div class="lh-auth-switch" id="lh-auth-switch-row">New to LinkedHub? <button class="lh-auth-link" id="lh-auth-switch" type="button">Create account</button></div><div class="lh-auth-error" id="lh-auth-error" role="alert" aria-live="polite"></div></form></main>';
    document.body.append(root);
    const $ = selector => root.querySelector(selector);
    let mode = 'login', busy = false, email = '';
    const setError = (message, success = false) => { const el = $('#lh-auth-error'); el.textContent = message || ''; el.classList.toggle('lh-auth-success', success); };
    const setBusy = value => { busy = value; $('#lh-auth-submit').disabled = value; $('#lh-auth-submit').textContent = value ? 'Please wait…' : mode.startsWith('verify-') ? 'Verify code' : mode === 'signup' ? 'Create account' : mode === 'forgot' ? 'Send recovery code' : mode === 'reset-password' ? 'Save new password' : 'Log in'; };
    function renderMode() { const signup=mode==='signup',verify=mode==='verify-signup'||mode==='verify-recovery'; $('#lh-auth-title').textContent=signup?'Create your account':mode==='forgot'?'Reset your password':mode==='reset-password'?'Create a new password':verify?'Verify your email':'Welcome back'; $('#lh-auth-subtitle').textContent=signup?'Create your LinkedHub account.':mode==='forgot'?'We’ll send a six-digit code to your email.':mode==='reset-password'?'Choose a new password for your account.':verify?'Enter the six-digit code sent to '+email+'.':'Log in to continue to LinkedHub.'; $('#lh-auth-name-fields').hidden=!signup; $('#lh-auth-password-wrap').hidden=verify||mode==='forgot'; $('#lh-auth-code-wrap').hidden=!verify; $('#lh-auth-forgot-row').hidden=mode!=='login'; $('#lh-auth-switch-row').hidden=verify||mode==='forgot'||mode==='reset-password'; $('#lh-auth-switch').textContent=signup?'Log in':'Create account'; $('#lh-auth-submit').textContent=verify?'Verify code':signup?'Create account':mode==='forgot'?'Send recovery code':mode==='reset-password'?'Save new password':'Log in'; $('#lh-auth-email').disabled=verify||mode==='reset-password'; $('#lh-auth-password').autocomplete=mode==='login'?'current-password':'new-password'; $('#lh-auth-password').value=''; $('#lh-auth-code').value=''; $('#lh-auth-name').required=signup; $('#lh-auth-username').required=signup; $('#lh-auth-password').required=!verify&&mode!=='forgot'; $('#lh-auth-code').required=verify; $('#lh-auth-email').value=email||$('#lh-auth-email').value; setError(''); setBusy(false); }
    $('#lh-auth-switch').addEventListener('click',()=>{email=$('#lh-auth-email').value.trim().toLowerCase();mode=mode==='signup'?'login':'signup';renderMode();});
    $('#lh-auth-forgot').addEventListener('click',()=>{email=$('#lh-auth-email').value.trim().toLowerCase();if(!email)return setError('Enter your email address first.');mode='forgot';renderMode();});
    $('#lh-auth-form').addEventListener('submit',async event=>{event.preventDefault();if(busy)return;email=$('#lh-auth-email').value.trim().toLowerCase();try{
      if(mode==='login'){const password=$('#lh-auth-password').value;if(!email||!password)return setError('Enter your email and password.');setBusy(true);setError('');const {data,error}=await api.signInWithPassword(email,password);if(error)throw error;if(!data.user)throw new Error('Sign-in did not return an account.');await api.ensureProfile(data.user);await api.startFeedRealtime();await api.startChannelsRealtime();root.remove();style.remove();callback(data.user);return;}
      if(mode==='signup'){const full_name=$('#lh-auth-name').value.trim(),username=$('#lh-auth-username').value.trim(),password=$('#lh-auth-password').value;if(!email||!full_name||!/^[a-zA-Z0-9_]{3,24}$/.test(username))return setError('Enter your name and a username with 3–24 letters, numbers or underscores.');if(password.length<8)return setError('Use a password with at least 8 characters.');setBusy(true);setError('');const {data:usernameOwner,error:usernameError}=await client.from('profiles').select('id').eq('username',username.toLowerCase()).maybeSingle();if(usernameError)throw usernameError;if(usernameOwner){setBusy(false);return setError('That username is already taken. Please choose another.');}const {error}=await api.signUpWithPassword(email,password,{full_name,username:username.toLowerCase()});if(error)throw error;mode='verify-signup';renderMode();setError('Verification code sent. Check your inbox and spam folder.',true);return;}
      if(mode==='forgot'){if(!email)return setError('Enter your account email.');setBusy(true);setError('');const {error}=await api.resetAccountPassword(email);if(error)throw error;mode='verify-recovery';renderMode();setError('If the account exists, a recovery code has been sent.',true);return;}
      if(mode==='verify-signup'||mode==='verify-recovery'){const token=$('#lh-auth-code').value.trim();if(!/^\d{6}$/.test(token))return setError('Enter the six-digit code from your email.');const type=mode==='verify-recovery'?'recovery':'signup';setBusy(true);setError('');const {data,error}=await api.verifyEmailOtp(email,token,type);if(error)throw error;if(!data.user)throw new Error('Verification succeeded but no user session was returned.');if(type==='recovery'){mode='reset-password';renderMode();setError('Email verified. Set your new password.',true);return;}await api.ensureProfile(data.user,{full_name:$('#lh-auth-name').value.trim(),username:$('#lh-auth-username').value.trim()});await api.startFeedRealtime();await api.startChannelsRealtime();root.remove();style.remove();callback(data.user);return;}
      if(mode==='reset-password'){const password=$('#lh-auth-password').value;if(password.length<8)return setError('Use a password with at least 8 characters.');setBusy(true);setError('');const {data,error}=await client.auth.updateUser({password});if(error)throw error;if(!data.user)throw new Error('Password update did not return an account.');await api.ensureProfile(data.user);await api.startFeedRealtime();await api.startChannelsRealtime();root.remove();style.remove();callback(data.user);return;}
    }catch(error){console.error('LinkedHub authentication failed:',error);setError(error?.message||'Authentication failed. Please try again.');setBusy(false);}});
    $('#lh-auth-email').focus();
  }
  api.requireAuth = async callback => {
    appAuthCallback = callback;
    try {
      const { data, error } = await api.getSession();
      if (error) throw error;
      if (location.hash.includes('reset-password')) { mountPasswordRecovery(); return; }
      if (data.session?.user) {
        await api.ensureProfile(data.session.user);
        await api.startFeedRealtime();
          await api.startChannelsRealtime();
        callback(data.session.user);
      } else {
        mountAuth(callback);
      }
    } catch (error) {
      showFatal(error.message || 'Could not establish a secure Supabase session.');
    }
  };

  client.from('profiles').select('id').limit(1).then(({ error }) => {
    announce(error ? { status: 'error', error: error.message } : { status: 'connected', url: SUPABASE_URL });
  }).catch(error => announce({ status: 'error', error: error.message }));
})();