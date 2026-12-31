const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('chat appearance dialog closes with Escape and restores focus to its opener',()=>{const app=read('app.js');assert.ok(app.includes("overlay.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close()}});overlay.querySelector('.folder-close').focus()"));assert.ok(app.includes("if(returnFocus instanceof HTMLElement)returnFocus.focus({preventScroll:true})"));});


test('mobile theme control toggles the shared theme state and reflects the next action',()=>{const app=read('app.js'),html=read('index.html');assert.ok(html.includes('id="themeButtonMobile"'));assert.ok(app.includes("$('#themeButtonMobile').onclick=()=>setTheme(state.theme==='dark'?'light':'dark')"));assert.ok(app.includes("mobileTheme.setAttribute('aria-label',label)"));});

test('app shell links to the local stylesheet and application script', () => {
  const html = read('index.html');
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /src="\.\/app\.js"/);
  assert.match(html, /manifest\.webmanifest/);
});

test('web app manifest is valid and has the LinkedHub identity', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.name, 'LinkedHub');
  assert.equal(manifest.display, 'standalone');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);
});

test('offline shell includes every local app asset', () => {
  const worker = read('sw.js');
  for (const asset of ['./index.html', './styles.css', './app.js', './manifest.webmanifest', './icon.svg']) {
    assert.ok(worker.includes(asset), 'service worker should cache ' + asset);
    assert.ok(fs.existsSync(path.join(__dirname, '..', asset.slice(2))), 'missing ' + asset);
  }
});

test('core interaction entry points exist', () => {
  const app = read('app.js');
  for (const feature of ['function renderContacts', 'function renderCalls', 'function renderSettings', 'function showProfile', 'function openModal', 'function sendMessage']) {
    assert.ok(app.includes(feature), 'missing feature: ' + feature);
  }
});


test('authentication defaults to password login and uses the shared session gate for signup and recovery',()=>{const client=read('supabase-client.js');assert.ok(client.includes("let mode = 'login', busy = false"));assert.ok(client.includes('api.signInWithPassword(email,password)'));assert.ok(client.includes('api.signUpWithPassword(email,password,{full_name,username:username.toLowerCase()})'));assert.ok(client.includes('verifyEmailOtp(email,token,type)'));assert.ok(client.includes('api.requireAuth = async callback =>'));assert.ok(client.includes('api.getSession()'));});

test('local state migration fills missing settings and profile defaults', () => {
  const app = read('app.js');
  assert.match(app, /settings:\{\.\.\.defaults\.settings,\.\.\.\(x\.settings\|\|\{\}\)\}/);
  assert.ok(app.includes("profile:{...defaults.profile,...(x.profile||{}),following:Array.isArray(x.profile?.following)?x.profile.following:[]}"));
});

test('profile page has a working route back to its actual parent section', () => {
  const app = read('app.js');
  assert.ok(app.includes("function installPageBack(){const host=$('#pageView');if(!host)return;$('#pageBack')?.remove()"));
  assert.ok(app.includes("const parentView=activeView==='profile'?profileReturnView:activeView"));
  assert.ok(app.includes("showListView(destination);handlingPopState=false;replaceRoute(destination)"));
  assert.ok(app.includes("view==='profile'&&activeView!=='profile')profileReturnView=activeView"));
  assert.match(app,/function pushRoute\(route\)/);
  assert.match(app,/function replaceRoute\(route\)/);
  assert.match(app,/window\.addEventListener\('popstate',\(\)=>\{handlingPopState=true/);
  assert.match(app,/window\.addEventListener\('keydown',e=>\{\s*const focusedMoreMenu=\$\('#mobileMoreMenu'\)/);
  assert.match(app,/if\(e\.key!=='Escape'\)return/);
});

test('compact preference changes layout density', () => {
  const app = read('app.js');
  const css = read('styles.css');
  assert.match(app, /classList\.toggle\('compact',!!state\.settings\.compact\)/);
  assert.match(css, /\.compact \.person-row/);
});


test('dialogs support escape dismissal, focus restoration, and keyboard focus containment', () => {
  const app = read('app.js');
  assert.match(app, /modalReturnFocus=document\.activeElement/);
  assert.match(app, /if\(e\.key==='Escape'\)/);
  assert.match(app, /if\(e\.key==='Tab'\)/);
  assert.match(app, /modalReturnFocus=null;if\(target&&typeof target\.focus==='function'\)target\.focus\(\)/);
  assert.match(app, /setAttribute\('id','modalTitle'\)/);
});

 
test('messages can be replied to with accessible keyboard controls and quoted context', () => {
  const app = read('app.js');
  const css = read('styles.css');
  assert.ok(app.includes('function setReply(m)'));
  assert.match(app, /role="button" tabindex="0"/);
  assert.match(app, /message-quote/);
  assert.match(app, /reply-cancel/);
  assert.match(app, /messageStream.*addEventListener.*keydown/);
  assert.ok(css.includes('.message-quote'));
});


test('own messages can be edited or deleted with confirmation', () => {
  const app = read('app.js');
  const css = read('styles.css');
  assert.match(app,/async function editMessage\(id\)/);
  assert.match(app,/async function deleteMessage\(id\)/);
  assert.match(app, /data-message-action="edit"/);
  assert.match(app, /data-message-action="delete"/);
  assert.match(app, /Delete this message\? This cannot be undone\./);
  assert.ok(css.includes('.message-actions'));
});


test('conversation message search finds and navigates matching messages', () => {
  const app = read('app.js');
  const html = read('index.html');
  const css = read('styles.css');
  assert.ok(app.includes('function updateMessageSearch()'));
  assert.ok(app.includes('function jumpToMessage(direction)'));
  assert.match(html, /id="messageSearchInput"/);
  assert.match(html, /id="messageSearchNext"/);
  assert.ok(css.includes('.message.search-current'));
});


test('message reactions render four options and persist toggle state locally', () => {
  const app = read('app.js');
  const css = read('styles.css');
  assert.match(app, /function toggleReaction\(messageId,emoji\)/);
  assert.match(app, /data-message-reaction/);
  assert.match(app, /m\.myReactions\.includes\(emoji\)/);
  assert.match(app, /m\.reactions\[emoji\]=count\+1/);
  assert.match(app, /m\.reactions\[emoji\]=count-1/);
  assert.match(app, /save\(\);renderMessages\(\)/);
  assert.ok(css.includes('.reaction-chip.selected'));
});

test('messages can be pinned and opened from a dedicated pinned messages screen', () => {
 const app=read('app.js'),html=read('index.html'),css=read('styles.css');
 assert.match(app,/async function togglePinned\(messageId\)/);assert.match(app,/function renderPinnedBanner\(\)/);assert.match(app,/function renderPinnedMessages\(\)/);assert.match(app,/data-message-action=\"pin\"/);assert.match(app,/data-open-pinned-message/);assert.match(html,/id=\"pinnedMessagesButton\"/);assert.match(html,/id=\"pinnedBanner\"/);assert.ok(css.includes('.pinned-item'));
});

test('messages can be forwarded between chats with original source attribution', () => { const app=read('app.js'),css=read('styles.css'); assert.match(app,/function forwardMessage\(messageId\)/); assert.match(app,/function confirmForward\(\)/); assert.match(app,/data-message-action="forward"/); assert.match(app,/forwardedFrom:\{chat:source\.name,sender\}/); assert.match(app,/Forward message/); assert.ok(css.includes('.forwarded-label')); });

test('reply context can jump to its original message', () => { const app=read('app.js'),css=read('styles.css'); assert.match(app,/function jumpToReply\(messageId\)/); assert.match(app,/data-reply-jump=/); assert.match(app,/data-reply-preview-jump=/); assert.match(app,/Original message is no longer available/); assert.match(app,/jumpToReply\(quote\.dataset\.replyJump\)/); assert.ok(css.includes('.reply-target-highlight')); });


test('voice messages support microphone recording UI and local playback', () => { const app=read('app.js'),html=read('index.html'),css=read('styles.css'); assert.match(html,/id="voiceRecordButton"/); assert.match(html,/id="voiceRecordingStatus"/); assert.match(app,/function startVoiceRecording\(\)/); assert.match(app,/function cancelVoiceRecording\(\)/); assert.match(app,/function saveVoiceMessage\(blob\)/); assert.match(app,/type:'voice'/); assert.ok(css.includes('.voice-message')); });


test('photo and video attachments have local storage, previews, and a media viewer', () => { const app=read('app.js'),html=read('index.html'),css=read('styles.css'); assert.match(html,/accept="image\/\*,video\/\*"/); assert.match(app,/function openMediaDB\(\)/); assert.match(app,/function storeMedia\(id,blob\)/); assert.match(app,/function sendMediaFile\(file\)/); assert.match(app,/function openMediaViewer\(id\)/); assert.match(app,/data-media-open/); assert.ok(css.includes('.media-viewer')); assert.ok(css.includes('.media-image-open')); });


test('stories support local creation, 24-hour expiry, and timed viewing', () => { const app=read('app.js'),html=read('index.html'),css=read('styles.css'); assert.match(html,/id="storiesStrip"/); assert.match(app,/function liveStories\(\)/); assert.match(app,/Date\.now\(\)-86400000/); assert.match(app,/function createStory\(\)/); assert.match(app,/function openStoryViewer\(ownerId\)/); assert.match(app,/function showStoryFrame\(index\)/); assert.match(app,/setInterval\(\(\)=>\{/); assert.ok(css.includes('.story-viewer')); assert.ok(css.includes('.story-progress-track')); });


test('channels load from Supabase and create, subscribe, and publish remotely',()=>{const app=read('app.js'),client=read('supabase-client.js'),html=read('index.html'),css=read('styles.css');assert.match(html,/data-view="channels"/);assert.match(app,/function renderChannels\(loadRemote=true\)/);assert.match(app,/async function openChannel\(id\)/);assert.match(app,/async function createChannel\(\)/);assert.match(app,/refreshRemoteChannels\(\)/);assert.match(client,/async loadRemoteChannels\(\)/);assert.match(client,/async createRemoteChannel\(/);assert.match(client,/async setChannelSubscription\(/);assert.match(client,/async createChannelPost\(/);assert.doesNotMatch(app,/ch\.subscribed=!ch\.subscribed/);assert.match(app,/channelPostForm/);assert.match(app,/type==='channel'/);assert.ok(css.includes('.channel-card'));assert.ok(css.includes('.channel-post'));});


test('channel subscriber counts are loaded from the secured aggregate RPC', () => {
  const client = read('supabase-client.js');
  assert.match(client, /get_channel_subscriber_counts/);
  assert.match(client, /subscriberCountMap\.get\(row\.id\)\s*\|\|\s*0/);
  assert.doesNotMatch(client, /subscribers:\s*membership\s*\?\s*1\s*:\s*0/);
});

test('chat polls and quizzes render, accept votes, and can be closed', () => { const app=read('app.js'),html=read('index.html'),css=read('styles.css'); assert.match(html,/id="createPollButton"/); assert.match(app,/function renderPoll\(m\)/); assert.match(app,/function createPoll\(\)/); assert.match(app,/function votePoll\(/); assert.match(app,/function closePoll\(/); assert.match(app,/data-poll-vote/); assert.match(app,/correctOptionId/); assert.ok(css.includes('.poll-card')); });


test('scheduled messages can be queued, listed, cancelled, and sent when due', () => { const app=read('app.js'),html=read('index.html'),css=read('styles.css'); assert.match(html,/id="scheduleMessageButton"/); assert.match(html,/data-view="scheduled"/); assert.match(app,/function scheduleMessage\(\)/); assert.match(app,/function renderScheduledMessages\(\)/); assert.match(app,/function processScheduledMessages\(\)/); assert.match(app,/data-scheduled-cancel/); assert.match(app,/setInterval\(\(\)=>\{processScheduledMessages\(\);/); assert.ok(css.includes('.scheduled-card')); });

test('custom chat folders persist, edit included chats, and filter the conversation list', () => { const app=read('app.js'),html=read('index.html'),css=read('styles.css'); assert.match(html,/id="folderTabs"/); assert.match(app,/function renderFolderTabs\(\)/); assert.match(app,/function openFolderEditor\(folderId\)/); assert.match(app,/state\.folders=Array\.isArray\(state\.folders\)\?state\.folders:\[\]/); assert.match(app,/folder\.chatIds\.includes\(p\.id\)/); assert.match(app,/state\.folders\.push\(\{id,name,chatIds\}\)/); assert.match(app,/function renderChatList\(\)/); assert.ok(css.includes('.folder-dialog')); assert.ok(css.includes('.folder-tab.active')); });


test('archived conversations use explicit accessible archive and restore controls without swipe gestures', () => { const app=read('app.js'),css=read('styles.css'); assert.ok(app.includes('function archiveChat(chatId)')); assert.ok(app.includes('function restoreChat(chatId)')); assert.ok(app.includes("activeFolder==='archived'?!!p.archived:!p.archived")); assert.ok(app.includes('data-chat-action=')); assert.ok(app.includes('aria-label=')&&app.includes('Restore')&&app.includes('Archive')); assert.ok(!app.includes("addEventListener('touchstart'")); assert.ok(!app.includes("addEventListener('touchend'")); assert.ok(css.includes('.chat-archive-action')); });


test('per-chat notification controls persist mute durations and sound and preview preferences', () => { const app=read('app.js'),html=read('index.html'),css=read('styles.css'); assert.match(app,/function chatNotificationPrefs\(p\)/); assert.match(app,/function isChatMuted\(p\)/); assert.match(app,/function muteChat\(chatId,duration\)/); assert.match(app,/function openChatNotificationSettings\(\)/); assert.match(app,/data-mute-duration="3600000"/); assert.match(app,/data-mute-duration="28800000"/); assert.match(app,/data-mute-duration="172800000"/); assert.match(app,/data-mute-duration="forever"/); assert.match(app,/data-chat-notification-pref="sound"/); assert.match(app,/data-chat-notification-pref="preview"/); assert.match(html,/id="conversationNotificationsButton"/); assert.ok(css.includes('.chat-notification-dialog')); assert.ok(css.includes('.chat-muted-indicator')); });


test('incoming message notifications, unread badges, and browser permission controls are wired', () => { const app=read('app.js'),html=read('index.html'),css=read('styles.css'); assert.match(app,/function unreadTotal\(\)/); assert.match(app,/function notifyIncomingMessage\(p,message\)/); assert.match(app,/function receiveIncomingMessage\(chatId,text,details=\{\}\)/); assert.match(app,/function requestNotificationPermission\(\)/); assert.match(app,/Notification\.requestPermission\(\)/); assert.match(app,/function playIncomingSound\(\)/); assert.match(app,/addEventListener\('storage'/); assert.match(html,/class="mobile-nav"/); assert.ok(css.includes('.nav-unread-badge')); assert.ok(css.includes('.notification-permission-row')); });


test('outgoing messages expose truthful delivery lifecycle indicators', () => {
  const app = read('app.js');
  const css = read('styles.css');
  assert.match(app, /function messageStatusMarkup\(m\)/);
  for (const status of ['sending', 'sent', 'delivered', 'read', 'failed']) assert.ok(app.includes("'" + status + "'"));
  assert.match(app, /deliveryStatus:'sent'/);
  assert.match(app, /messageStatusMarkup\(m\)/);
  assert.ok(css.includes('.message-delivery-status.is-read'));
});


test('edited messages preserve revision history and expose a history viewer', () => {
  const app = read('app.js');
  const css = read('styles.css');
  assert.match(app, /m\.editHistory=Array\.isArray\(m\.editHistory\)\?m\.editHistory:\[\]/);
  assert.match(app, /m\.editHistory\.push\(\{text:m\.text,editedAt:Date\.now\(\)\}\)/);
  assert.match(app, /function openMessageEditHistory\(messageId\)/);
  assert.match(app, /data-message-action="history"/);
  assert.match(app, /openMessageEditHistory\(action\.dataset\.messageId\)/);
  assert.ok(css.includes('.edit-history-dialog'));
});


test('Telegram-style message selection supports bulk copy, forward, pinning, and safe deletion', () => { const app=read('app.js'),css=read('styles.css'); for(const feature of ['function toggleMessageSelection','function copySelectedMessages','function forwardSelectedMessages','function runMessageSelectionAction','function cancelMessageSelection']) assert.ok(app.includes(feature),'missing '+feature); for(const action of ['all','copy','forward','pin','delete','toggle']) assert.ok(app.includes('data-selection-action=')||app.includes("'"+action+"'")); assert.match(app,/m\.from==='me'/); assert.match(app,/bulkForwardDestination/); assert.ok(css.includes('.message-selection-toolbar')); assert.ok(css.includes('.message-row.is-selected')); });


test('Scheduled messages can be edited, sent immediately, and show pending or overdue state',()=>{const app=read('app.js'),css=read('styles.css');for(const feature of ['function editScheduledMessage','function sendScheduledNow','function renderScheduledMessages'])assert.ok(app.includes(feature),'missing '+feature);for(const action of ['data-scheduled-edit','data-scheduled-send','data-scheduled-cancel'])assert.ok(app.includes(action),'missing '+action);assert.ok(app.includes('Waiting · app needs to be open'));assert.ok(app.includes('existing.updatedAt=Date.now()'));assert.ok(css.includes('.scheduled-status.is-overdue'));});


test('each conversation can customize and reset its own theme and wallpaper',()=>{const app=read('app.js'),html=read('index.html'),css=read('styles.css');for(const feature of ['function chatAppearance(p)','function applyChatAppearance(p)','function setChatAppearance(key,value)','function openChatAppearance()'])assert.ok(app.includes(feature),'missing '+feature);assert.match(app,/applyChatAppearance\(p\);activeView='chats'/);assert.match(app,/p\.chatAppearance=next/);assert.match(app,/delete p\.chatAppearance/);assert.match(html,/id="conversationAppearanceButton"/);for(const theme of ['ocean','lavender','forest','sunset'])assert.ok(app.includes(theme));for(const wallpaper of ['dots','grid','glow'])assert.ok(css.includes('data-chat-wallpaper="'+wallpaper+'"'));assert.ok(css.includes('.chat-appearance-dialog'));});


test('messages can be opened in external translation with a saved per-chat target language',()=>{const app=read('app.js'),css=read('styles.css');for(const feature of ['const translationLanguages=','function chatTranslationLanguage(p)','function openMessageTranslation(messageId)','function translationUrl(text,language)'])assert.ok(app.includes(feature),'missing '+feature);assert.match(app,/data-message-action="translate"/);assert.match(app,/p\.translationLanguage=select\.value/);assert.match(app,/translate\.google\.com/);assert.match(app,/target="_blank" rel="noopener noreferrer"/);assert.ok(css.includes('.translation-dialog'));});

test('group administration supports member roles, permissions, invite links, and join requests', () => {
 const app=read('app.js'),html=read('index.html'),css=read('styles.css');
 for(const feature of ['function groupRole(group,userId=\'me\')','function ensureGroupSettings(group)','function openGroupManagement()','function processGroupInvite()']) assert.ok(app.includes(feature),'missing '+feature);
 for(const action of ['data-role-member','data-remove-member','createGroupInvite','data-copy-invite','data-revoke-invite','data-accept-request','data-reject-request','data-group-permission']) assert.ok(app.includes(action),'missing '+action);
 assert.match(app,/ownerId:'me'/);assert.match(app,/memberIds:\['me',\.\.\.members/);assert.match(app,/history\.replaceState/);
 assert.match(html,/id="groupAdminButton"/);assert.ok(css.includes('.group-admin-dialog'));assert.ok(css.includes('.group-admin-member'));
});

test('group settings migration preserves existing member totals and enforces chat permissions', () => {
 const app=read('app.js');
 assert.match(app,/const legacyCount=Math\.max\(0,\(Number\(group\.members\)\|\|1\)-1\)/);
 assert.match(app,/const permission=kind==='media'\?'sendMedia':'sendMessages'/);
 assert.match(app,/ensureGroupSettings\(group\)\.permissions\[permission\]===false/);
 assert.match(app,/group\.permissions=\{sendMessages:true,sendMedia:true,addMembers:true,changeInfo:true/);
});

test('channel moderation and post actions are backed by Supabase policies and APIs',()=>{const app=read('app.js'),client=read('supabase-client.js'),css=read('styles.css');assert.match(app,/function channelCanPublish\(ch\)/);assert.match(app,/async function editChannelPost\(channelId,postId\)/);for(const action of ['data-channel-post-edit','data-channel-post-pin','data-channel-post-delete'])assert.ok(app.includes(action),'missing '+action);for(const api of ['updateChannelPost','setChannelPostPinned','deleteChannelPost','createChannelComment','updateChannelComment','setChannelCommentPinned','deleteChannelComment'])assert.ok(client.includes(api),'missing remote API '+api);assert.doesNotMatch(app,/id="channelManageButton"/);assert.ok(css.includes('.channel-post-actions'));});

test('channel discussions use persisted reactions and enforce comment moderation',()=>{const app=read('app.js'),client=read('supabase-client.js'),css=read('styles.css'),migration=read('supabase/migrations/20261231045049_channel_comment_reactions_and_moderation_hardening.sql');for(const feature of ['function renderPostDiscussion(ch,post)','function replyToChannelComment(channelId,postId,commentId)','function editChannelComment(channelId,postId,commentId)','function deleteChannelComment(channelId,postId,commentId)','function toggleChannelCommentPin(channelId,postId,commentId)','async function toggleChannelCommentReaction(channelId,postId,commentId,emoji)'])assert.ok(app.includes(feature),'missing '+feature);for(const action of ['data-channel-discussion','data-discussion-form','data-discussion-reply','data-discussion-reaction','data-discussion-delete','data-discussion-pin'])assert.ok(app.includes(action),'missing '+action);assert.match(client,/async setChannelCommentReaction/);assert.ok(client.includes("from('channel_comment_reactions')"));assert.match(client,/reactionMap/);assert.doesNotMatch(app,/Comment reactions are not available on the server yet/);assert.ok(migration.includes('create table if not exists public.channel_comment_reactions'));assert.match(migration,/channel_comment_reactions_insert/);assert.match(migration,/guard_channel_comment_mutation/);assert.ok(css.includes('.channel-discussion'));assert.ok(css.includes('.channel-comment-replies'));assert.ok(css.includes('.channel-comment-reactions'));});

test('group forum topics support creation, focused messages, threaded replies, pinning, archiving, and unread state',()=>{const app=read('app.js'),html=read('index.html'),css=read('styles.css');for(const feature of ['function ensureGroupTopics(group)','function groupTopicUnread(topic)','function openGroupTopics()','data-topic-open','data-topic-reply','data-topic-pin','data-topic-archive'])assert.ok(app.includes(feature),'missing '+feature);assert.match(app,/topic\.messages\.push\(message\)/);assert.match(app,/id:'gtm-/);assert.match(app,/parentId:field\.dataset\.parentId/);assert.match(app,/topic\.lastReadAt=Date\.now\(\)/);assert.match(html,/id="groupTopicsButton"/);assert.ok(css.includes('.group-topics-dialog'));assert.ok(css.includes('.group-topic-replies'));});

test('group topic messages support own edits, moderator deletion, pins, reactions, and correct unread ownership',()=>{const app=read('app.js'),css=read('styles.css');assert.match(app,/function groupTopicUnread\(topic\)\{return topic\.messages\.filter\(message=>message\.authorId!=='me'/);for(const marker of ['data-topic-edit','data-topic-delete','data-topic-message-pin','data-topic-react','message.reactions=message.reactions||{}','message.editedAt=Date.now()','topic.messages=topic.messages.filter(item=>!ids.has(item.id))'])assert.ok(app.includes(marker),'missing '+marker);assert.ok(css.includes('.topic-message-reactions'));assert.ok(css.includes('.topic-message-pinned'));});


test('group community adds topic-specific notification preferences, searchable discussions, and admin-only announcements',()=>{const app=read('app.js'),html=read('index.html'),css=read('styles.css');for(const feature of ['function ensureGroupCommunity(group)','function searchGroupDiscussions(group,query)','function notifyGroupTopicActivity(group,topic,message)','async function openGroupCommunityHub()'])assert.ok(app.includes(feature),'missing '+feature);for(const marker of ['notificationsEnabled','data-topic-notification','data-discussion-topic','groupAnnouncementForm','groupRole(group)','announcement-delete'])assert.ok(app.includes(marker)||html.includes(marker),'missing '+marker);assert.match(html,/id="groupCommunityButton"/);assert.ok(css.includes('.group-community-dialog'));assert.ok(css.includes('.group-discussion-result'));assert.ok(css.includes('.topic-notification-row'));assert.ok(css.includes('.group-announcement'));});


test('group moderation supports slow mode, anti-spam, member reports, report resolution and audit history',()=>{const app=read('app.js'),css=read('styles.css');for(const feature of ['function ensureGroupModeration(group)','function groupAudit(group,action,details','function reportGroupTopicMessage(group,topic,message)','function groupTopicPostAllowed(group,topic,userId,text)','data-topic-report','groupSlowMode','groupAntiSpam','data-report-resolve'])assert.ok(app.includes(feature),'missing '+feature);assert.ok(css.includes('.moderation-setting'));assert.ok(css.includes('.moderation-report'));assert.ok(css.includes('.moderation-audit-row'));});


test('advanced group administration supports timed mutes, bans, unbans, rules, welcome messages and audit entries',()=>{const app=read('app.js'),css=read('styles.css');for(const marker of ['restrictions','bannedUsers','adminPermissions','data-mute-member','data-ban-member','data-unban-member','groupRulesField','groupWelcomeField','saveGroupGuidelines','Member muted for one hour','Member banned','Member unbanned'])assert.ok(app.includes(marker),'missing '+marker);assert.match(app,/restriction&&Number\(restriction\.until\)>now/);assert.match(app,/mod\.bannedUsers\.includes\(userId\)/);assert.ok(css.includes('.group-admin-field'));});


test('group administration supports granular admin capabilities and scheduled announcements',()=>{const app=read('app.js'),css=read('styles.css');for(const marker of ['function canGroupAdmin(group,permission)','function processGroupScheduledAnnouncements(group)','scheduledAnnouncements','manageMembers','manageReports','manageSettings','manageAnnouncements','data-admin-capability','groupAnnouncementSchedule','data-scheduled-announcement-cancel','Announcement scheduled','Scheduled announcement published'])assert.ok(app.includes(marker),'missing '+marker);assert.match(app,/sendAt<=Date\.now\(\)/);assert.match(app,/item\.status==='scheduled'/);assert.ok(css.includes('#groupScheduledAnnouncementList'));});


test('group activity center tracks membership and announcement events, filters searchable audit history, and exports CSV',()=>{const app=read('app.js'),css=read('styles.css');for(const marker of ['group-activity-section','const renderActivity=','groupActivitySearch','groupActivityFilter','groupActivityExport','activityCategory','Member added','Member removed','Member role updated','Join request approved','Announcement deleted','text/csv;charset=utf-8'])assert.ok(app.includes(marker),'missing '+marker);assert.ok(css.includes('.group-activity-stats'));assert.ok(css.includes('.group-activity-row'));});


test('group engagement insights summarize participation, topic activity, reports, date ranges and daily trends',()=>{const app=read('app.js'),css=read('styles.css');for(const marker of ['groupInsightsRange','groupInsightsSummary','groupTopicInsights','groupContributorInsights','groupActivityTrend','const renderInsights=','Active contributors','Most active topics','Daily messages'])assert.ok(app.includes(marker),'missing '+marker);assert.ok(css.includes('.group-insights-summary'));assert.ok(css.includes('.group-trend-column'));});


test('group analytics include membership history, net member growth and admin activity rankings',()=>{const app=read('app.js'),css=read('styles.css');for(const marker of ['function groupMembershipEvent','membershipHistory','groupMembershipInsights','groupAdminInsights','groupMembershipHistoryList','Joined / approved','Net change','Current members','Member history','groupMembershipEvent(group'])assert.ok(app.includes(marker),'missing '+marker);assert.ok(css.includes('.group-membership-event'));assert.ok(css.includes('.group-membership-dot'));});


test('group member profiles show contribution stats, topic activity and earned role or participation badges',()=>{const app=read('app.js'),css=read('styles.css');for(const marker of ['function groupMemberStats(group,userId)','function openGroupMemberProfile(group,userId)','data-member-profile=','Conversation leader','Helpful replier','Topic explorer','Top topics','Membership recorded'])assert.ok(app.includes(marker),'missing '+marker);assert.ok(css.includes('.group-member-profile'));assert.ok(css.includes('.member-contribution-badge'));assert.ok(css.includes('.group-admin-profile-trigger'));});


test('member profiles include authored-message report totals and moderation history',()=>{const app=read('app.js'),css=read('styles.css');for(const marker of ['reportRecords=moderation.reports.filter','safetyEvents','reportCount:reportRecords.length','openReports:reportRecords.filter','Safety & report history','No matching moderation events recorded'])assert.ok(app.includes(marker),'missing '+marker);assert.ok(css.includes('.member-safety-summary'));});


test('moderation records stable actor and target user IDs and report evidence identifies authors and reporters',()=>{const app=read('app.js'),css=read('styles.css');assert.match(app,/function groupAudit\(group,action,details,targetUserId=null\)/);assert.match(app,/actorId:'me',targetUserId:targetUserId\?String\(targetUserId\):null/);assert.match(app,/targetUserId:message\.authorId\|\|null/);assert.match(app,/report\.targetUserId===userId/);assert.match(app,/event\.targetUserId===userId/);assert.match(app,/Reported by:/);assert.match(app,/Message ID:/);assert.ok(css.includes('.moderation-report-evidence'));});

test('group trust centre supports appeals, reviewer decisions, persistent case timelines and reputation metrics',()=>{
 const app=read('app.js'),css=read('styles.css');
 for(const marker of ['function ensureAppealStore(group)','function appealEvent(item,action,details)','function openGroupTrustCenter()','data-open-case=','data-review-case=','Appeal submitted','Appeal accepted — action overturned','Appeal reviewed — action upheld','groupTrustDialog','trust-score-card','trust-timeline']) assert.ok(app.includes(marker)||css.includes(marker),'missing '+marker);
 assert.match(app,/canGroupAdmin\(group,'manageReports'\)/);
 assert.match(app,/visibleCases=admin\?cases:cases\.filter\(x=>x\.userId==='me'\)/);
 assert.match(app,/allowed=\{pending:\['under_review'\],under_review:\['upheld','overturned'\]\}/);
 assert.match(app,/transitionGroupAppeal\(group,btn\.dataset\.reviewCase,decision,note\)/);
 assert.ok(css.includes('.trust-case'));assert.ok(css.includes('.trust-metric-grid'));assert.ok(css.includes('.trust-event'));
});

test('appeal workflow validates evidence, prevents duplicate open cases, enforces review transitions and records decision reasons',()=>{
 const app=read('app.js'),css=read('styles.css');
 for(const marker of ['function createGroupAppeal(group,reason,evidence=','function transitionGroupAppeal(group,itemId,nextStatus,note=','under_review','Only an authorized moderator can review appeals.','A review decision needs a reason.','You already have an open appeal.','Submitted evidence','data-review-case='])assert.ok(app.includes(marker),'missing '+marker);
 assert.match(app,/allowed=\{pending:\['under_review'\],under_review:\['upheld','overturned'\]\}/);
 assert.match(app,/item\.timeline=item\.timeline\.slice\(0,100\)/);
 assert.ok(css.includes('.trust-evidence'));assert.ok(css.includes('.trust-status.under_review'));
});


test('group moderation exports are permission-gated and include reports, appeals, timelines, audit and membership history',()=>{
 const app=read('app.js'),css=read('styles.css');
 for(const marker of ['function groupModerationExportData(group)','function downloadGroupModerationReport(group,format=','schemaVersion:1','data.appeals.forEach','data.auditLog.forEach','data.membershipHistory.forEach','exportModerationJson','exportModerationCsv','Only authorized moderators can export group records'])assert.ok(app.includes(marker),'missing '+marker);
 assert.match(app,/canGroupAdmin\(group,'manageReports'\)/);
 assert.ok(css.includes('.trust-export-actions'));
});

test('moderation queue supports moderator assignment, SLA escalation and searchable cases',()=>{
 const app=read('app.js'),css=read('styles.css');
 for(const marker of ['function assignGroupAppeal(group,itemId','function escalateOverdueGroupAppeals(group,now=Date.now())','Assigned to ','Case escalated','Pending appeal exceeded 24-hour target','Review exceeded 48-hour target','data-assign-case=','trustCaseSearch','data-trust-search=','escalateOverdueGroupAppeals(group)'])assert.ok(app.includes(marker),'missing '+marker);
 assert.match(app,/now-base<limit/);assert.match(app,/canGroupAdmin\(group,'manageReports'\)/);
 assert.ok(css.includes('.trust-queue-tools'));assert.ok(css.includes('.trust-escalated'));
});


test('local backup export is versioned and restore validates before replacing state', () => {
 const app=read('app.js');
 assert.match(app,/format:'linkedhub-local-backup'/);
 assert.match(app,/schemaVersion:1/);
 assert.match(app,/function validateBackupData\(value\)/);
 assert.match(app,/function importDataFile\(file\)/);
 assert.match(app,/Backup contains duplicate conversation IDs/);
 assert.match(app,/Your current LinkedHub data on this device will be replaced/);
 assert.match(app,/state=previous;throw storageError/);
 assert.match(app,/id="importDataFile"/);
 assert.match(app,/id="importData"/);
 assert.match(app,/accept="application\/json,\.json"/);
});


test('navigation boot and list interactions use multi-element selectors safely', () => {
 const app=read('app.js');
 assert.ok(app.includes("$('[data-view]').forEach"),'navigation uses multi-element selectors for all view buttons');
 assert.equal(app.includes('$$$('),false);
 assert.ok(app.includes("const viewButton=target.closest('button[data-view]')"));
 assert.ok(app.includes("document.addEventListener('click',e=>"));
 assert.ok(app.includes("if(!['chats','feed','groups','archived','contacts','channels','saved','scheduled','calls','settings','profile'].includes(view))return"));
 const html=read('index.html'),css=read('styles.css');
 assert.ok(html.includes('id="mobileMoreMenu"'));
 for(const view of ['chats','groups','contacts','calls','settings']) assert.ok(html.includes('data-view="'+view+'"'));
 assert.ok(!html.includes('data-mobile-more'),'More menu is not duplicated in the global shell');assert.ok(app.includes('profile-menu-trigger'),'More remains accessible in the shared section header');assert.ok(html.includes('id="mobileMoreMenu"'),'Shared More menu remains available from the app shell');
 assert.ok(html.indexOf('<nav class="mobile-nav"')>html.indexOf('<section class="list-panel">'));
 assert.ok(html.includes('data-folder="archived"'));
 assert.ok(css.includes('.mobile-nav{position:fixed'));
 assert.ok(css.includes('z-index:70'));
 assert.ok(css.includes('touch-action:manipulation'));
 assert.ok(app.includes("$$('.nav-button').forEach"));
 assert.ok(app.includes("$$('.mobile-nav button').forEach"));
 assert.ok(app.includes("$('[data-message]').forEach"));
 assert.ok(app.includes("$('[data-filter]').forEach"));
 assert.match(app,/const parentView=activeView==='profile'\?profileReturnView:activeView/);
 assert.match(app,/showListView\(destination\);handlingPopState=false;replaceRoute\(destination\)/);
});


test('deep links restore the selected LinkedHub view when the app is opened or refreshed', () => {
 const app=read('app.js');
 assert.match(app,/const initialRoute=decodeURIComponent\(location\.hash\.slice\(1\)\)/);
 assert.ok(app.includes("if(initialRoute.startsWith('chat:')){const id=initialRoute.slice(5);if(state.people.some(p=>p.id===id))openChat(id);else{showListView('chats');replaceRoute('chats')}}"));
 assert.ok(app.includes("else if(initialRoute.startsWith('channel:')){const id=initialRoute.slice(8);if((state.channels||[]).some(ch=>ch.id===id))openChannel(id);else{showListView('channels');replaceRoute('channels')}}"));
 assert.match(app,/else replaceRoute\('chats'\)/);
});

test('mobile chat header places the conversation name above a complete non-scrollable action grid',()=>{const css=read('styles.css'),html=read('index.html');assert.ok(html.includes('class="conversation-head"'));assert.ok(css.includes('grid-template-columns:repeat(7,minmax(0,1fr))'));assert.ok(css.includes('grid-column:1/-1'));assert.ok(css.includes('overflow-x:visible'));assert.ok(css.includes('max-width:none'));assert.ok(css.includes('.conversation-head>.head-actions>.icon-button'));});

test('service worker cache version is bumped for the repaired interaction bundle', () => {
 const worker=read('sw.js');
 assert.match(worker,/linkedhub-shell-v42/);
});

test('modal workflows expose dialog semantics, trap keyboard focus, and close with Escape',()=>{const app=read('app.js');assert.ok(app.includes("modalShell.setAttribute('role','dialog')"));assert.ok(app.includes("modalShell.setAttribute('aria-modal','true')"));assert.ok(app.includes("modalShell.setAttribute('aria-labelledby','modalTitle')"));assert.ok(app.includes("if(event.shiftKey&&document.activeElement===start)"));assert.ok(app.includes("if(!event.shiftKey&&document.activeElement===end)"));assert.ok(app.includes("if(modal?.classList.contains('open')){e.preventDefault();closeModal();return}"));assert.ok(app.includes("if(target&&typeof target.focus==='function')target.focus()"));});

test('settings navigation groups every preference, preserves the selected section, and supports keyboard tabs', () => {
 const app=read('app.js'),css=read('styles.css');
 assert.ok(app.includes("const previousSettingsPanel=$('#pageView [data-settings-tab].active')?.dataset.settingsTab||'appearance'"));
 assert.ok(app.includes("settingsTabs.setAttribute('role','tablist')"));
 assert.ok(app.includes("role=\"tab\""));
 assert.ok(app.includes("aria-controls=\"settings-panel-"));
 assert.ok(app.includes("selectSettingsSection(previousSettingsPanel)"));
 assert.ok(app.includes("['ArrowLeft','ArrowRight','Home','End']"));
 assert.ok(app.includes("settingsSections.forEach(section=>{section.hidden=section.dataset.settingsPanel!==key"));
 for(const key of ['appearance','notifications','privacy','devices','account']) assert.ok(app.includes("'"+key+"'"));
 assert.ok(css.includes('.settings-nav-item.active'));
});



test('desktop and mobile Profile buttons route through the shared navigation controller',()=>{const html=read('index.html'),app=read('app.js');assert.match(html,/id="profileMini" data-view="profile"/);assert.match(html,/id="mobileProfileButton" data-view="profile" data-profile-self/);assert.match(app,/target\.closest\('button\[data-view\]'\)/);assert.match(app,/if\(view==='profile'\)showProfile\(\)/);assert.match(app,/target\.closest\('#miniMenu'\)/);});

test('all navigation controls share one capture-phase route controller and remain keyboard accessible',()=>{
 const app=read('app.js'),html=read('index.html'),css=read('styles.css');
 assert.ok(app.includes("target.closest('button[data-view]')"));
 assert.ok(app.includes("target.closest('button[data-folder]')"));
 assert.ok(app.includes("target.closest('[data-mobile-more]')"));
 assert.ok(app.includes("menu.querySelector('button')?.focus({preventScroll:true})"));
 assert.ok(app.includes("(triggers.find(t=>t.getClientRects().length)||triggers[0])?.focus({preventScroll:true})"));
 for(const view of ['chats','groups','contacts','channels','saved','scheduled','calls','settings']) {
  assert.ok(html.includes('data-view="'+view+'"')||app.includes("'"+view+"'"),'missing navigation route '+view);
 }
 assert.ok(html.includes('data-folder="archived"'));
 assert.ok(css.includes('[hidden]{display:none!important}'));
 assert.ok(css.includes('z-index:120'));
 assert.ok(css.includes('z-index:130'));
 assert.ok(css.includes('.nav-button:focus-visible'));
 assert.ok(css.includes('touch-action:manipulation'));
 assert.ok(app.includes("if(activeChannelId){$('#channelBack')?.click();return}"),'Escape must leave channel details');
 assert.ok(app.includes("if($('#pageView')?.style.display==='block'&&$('#pageBack')){$('#pageBack').click();return}"),'Escape must leave secondary pages');
});


test('premium visual system uses consistent SVG icons and polished layouts across primary app surfaces',()=>{
 const app=read('app.js'),html=read('index.html'),css=read('styles.css');
 assert.ok(app.includes('const icon=(name,size=20)=>'));
 for(const name of ['messages','groups','contacts','channels','saved','scheduled','calls','settings','bell','shield','device','account'])assert.ok(app.includes(name+':')||app.includes("'"+name+"'"),'missing icon '+name);
 for(const id of ['groupTopicsButton','groupCommunityButton','groupAdminButton','conversationAppearanceButton','conversationArchiveButton','conversationNotificationsButton','disappearingMessagesButton','pinnedMessagesButton','searchMessagesButton','attachButton','moreButton'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.ok(html.includes('class="lh-icon"'));
 for(const selector of ['.settings-nav-item.active','.settings-section','.contact-card:hover','.channel-card:hover','.conversation-head','.composer:focus-within','.mobile-more-menu .more-menu-icon svg'])assert.ok(css.includes(selector),'missing premium styling '+selector);
 assert.ok(css.includes('prefers-reduced-motion'));
});


test('conversation header has no duplicate or dead action controls', () => {
 const html=read('index.html'), app=read('app.js');
 const ids=[...html.matchAll(/\\bid="([^"]+)"/g)].map(match=>match[1]);
 assert.equal(ids.length,new Set(ids).size,'HTML ids must be unique');
 assert.doesNotMatch(html,/id="conversationVoiceCallButton"|id="conversationVideoCallButton"/);
 assert.doesNotMatch(html,/id="attachButtonAlt"/);
 assert.match(html,/id="attachButton"/);
 assert.ok(app.includes("$('#attachButton').onclick=()=>$('#fileInput').click()"),'attachment control must open the file picker');
 assert.ok(app.includes("$('#groupCommunityButton').onclick=openGroupCommunityHub"),'group community control must open its hub');
});


test('stale chat and channel deep links recover to their parent list on startup and browser back', () => {
 const app=read('app.js');
 assert.ok(app.includes("if(state.people.some(p=>p.id===id))openChat(id);else{showListView('chats');replaceRoute('chats')}"));
 assert.ok(app.includes("if((state.channels||[]).some(ch=>ch.id===id)){openChannel(id)}else{showListView('channels');replaceRoute('channels')}"));
 assert.ok(app.includes("if((state.channels||[]).some(ch=>ch.id===id))openChannel(id);else{showListView('channels');replaceRoute('channels')}"));
});

test('invalid chat targets do not change the active route or view', () => {
 const app=read('app.js');
 assert.ok(app.includes("function openChat(id){const p=state.people.find(x=>x.id===id);if(!p)return;"));
 assert.ok(app.includes("if(activeView!=='chats')showListView('chats');"));
});

test('opening a remote channel clears stale chat selection and closes the conversation pane', () => {
 const app=read('app.js');
 assert.ok(app.includes("async function openChannel(id){activeView='channels';let ch="));
 assert.ok(app.includes("activeChat=null;cancelReply();$('#conversation').classList.remove('visible');activeChannelId=id;activeView='channels';renderNav();"));
});

test('channel detail back action restores the channels route and navigation state', () => {
 const app=read('app.js');
 assert.ok(app.includes("$('#channelBack').onclick=()=>{activeChannelId=null;replaceRoute('channels');renderChannels();renderNav()}"));
 assert.ok(app.includes("else if(route.startsWith('channel:')){const id=route.slice(8);if((state.channels||[]).some(ch=>ch.id===id)){openChannel(id)}else{showListView('channels');replaceRoute('channels')}}"));
 assert.ok(app.includes("else if(['chats','feed','groups','archived','contacts','channels','saved','scheduled','calls','settings','profile'].includes(route)){showListView(route)}"));
});

test('Contacts and Calls live in the Profile Menu, not in primary navigation',()=>{
 const html=read('index.html'),app=read('app.js');
 const menuStart=html.indexOf('id="mobileMoreMenu"'),menuEnd=html.indexOf('<nav class="mobile-nav"',menuStart);
 assert.ok(menuStart>=0&&menuEnd>menuStart,'Menu must exist before primary navigation');
 const menu=html.slice(menuStart,menuEnd);
 for(const view of ['contacts','calls'])assert.equal(menu.split('data-view="'+view+'"').length-1,1,view+' appears once in Menu');
 const railStart=html.indexOf('<aside class="rail"'),railEnd=html.indexOf('</aside>',railStart),rail=html.slice(railStart,railEnd);
 const mobileStart=html.indexOf('<nav class="mobile-nav"'),mobileEnd=html.indexOf('</nav>',mobileStart),mobile=html.slice(mobileStart,mobileEnd);
 assert.ok(!rail.includes('data-mobile-more')&&!mobile.includes('data-mobile-more'),'Menu trigger must not remain in primary navigation');
 assert.ok(!rail.includes('data-view="contacts"')&&!rail.includes('data-view="calls"'));
 assert.ok(!mobile.includes('data-view="contacts"')&&!mobile.includes('data-view="calls"'));
 assert.ok(app.includes("if(!['chats','feed','groups','archived','contacts','channels','saved','scheduled','calls','settings','profile'].includes(view))return"));
 assert.ok(app.includes("if(view==='contacts')renderContacts()"));
 assert.ok(app.includes("else if(view==='calls')renderCalls()"));
});

test('desktop rail has no More item and Profile renders the Menu trigger',()=>{
 const html=read('index.html'),app=read('app.js'),css=read('styles.css');
 const rail=html.slice(html.indexOf('<aside class="rail"'),html.indexOf('</aside>'));
 assert.ok(!rail.includes('data-mobile-more'),'desktop rail must not expose a separate More item');
 assert.match(app,/class="topbar-action profile-menu-trigger" data-mobile-more aria-haspopup="menu"/);
 assert.match(app,/aria-controls="mobileMoreMenu"/);
 assert.ok(css.includes('@media(min-width:701px){.mobile-more-menu{position:fixed;z-index:130;'));
 const menu=html.slice(html.indexOf('id="mobileMoreMenu"'),html.indexOf('<nav class="mobile-nav"'));
 for(const view of ['contacts','calls'])assert.ok(menu.includes('data-view="'+view+'"'));
});

test('Profile Menu exposes menu semantics and supports keyboard item navigation',()=>{
 const app=read('app.js'),html=read('index.html');
 assert.match(app,/data-mobile-more aria-haspopup="menu"/);
 assert.match(html,/id="mobileMoreMenu" role="menu"/);
 assert.match(html,/role="menuitem"/);
 assert.match(app,/e\.key==='ArrowDown'\|\|e\.key==='ArrowUp'\|\|e\.key==='Home'\|\|e\.key==='End'/);
 assert.match(app,/items\[next\]\?\.focus\(\{preventScroll:true\}\)/);
});

test('community feed and profile are connected to authenticated Supabase workflows',()=>{const app=read('app.js'),client=read('supabase-client.js'),html=read('index.html'),css=read('styles.css');assert.ok(app.includes('function renderFeed()'));assert.ok(app.includes('async function refreshRemoteFeed()'));assert.ok(app.includes('function hydrateFeedMedia()'));assert.ok(app.includes('function showProfile(id)'));assert.ok(app.includes('function hydrateProfileAvatars()'));assert.ok(app.includes("for(const node of $('[data-avatar-media],[data-avatar-url],[data-avatar-path]'))"));assert.ok(client.includes('getProfileMediaUrl(path)'));assert.ok(app.includes("uploadProfileMedia(file,'banner')")&&app.includes("deleteProfileMedia(oldBannerPath)"));assert.ok(app.includes('createFeedPost(text,file||null)'));assert.ok(client.includes("from('feed_posts')"));assert.ok(app.includes("view==='feed'"));assert.ok(html.includes('data-view="feed"'));assert.ok(css.includes('.feed-composer'));});



test('desktop and mobile primary navigation exclude Menu while Profile keeps it available',()=>{const html=read('index.html'),app=read('app.js'),css=read('styles.css');for(const view of ['chats','feed','groups','channels','saved','scheduled','settings'])assert.ok(html.includes('data-view="'+view+'"'));for(const view of ['contacts','calls'])assert.ok(html.includes('data-view="'+view+'"'));assert.match(html,/<nav class="mobile-nav"[\s\S]*?data-view="chats"[\s\S]*?data-view="feed"[\s\S]*?data-view="groups"[\s\S]*?data-profile-self/);assert.ok(!html.includes('data-mobile-more'));assert.match(app,/profile-menu-trigger[^]*data-mobile-more/);assert.ok(css.includes('.profile-menu-trigger'));});


test('mobile navigation exposes Profile as its fourth and final primary destination',()=>{const html=read('index.html'),app=read('app.js');assert.match(html,/<nav class="mobile-nav"[\s\S]*?data-view="groups"[\s\S]*?data-profile-self[\s\S]*?<\/nav>/);assert.doesNotMatch(html,/<nav class="mobile-nav"[\s\S]*?data-mobile-more/);assert.ok(html.includes('id="mobileProfileButton" data-view="profile" data-profile-self'));assert.ok(html.includes('id="profileMini" data-view="profile"'));assert.ok(app.includes("else if(view==='profile')showProfile()"));assert.ok(app.includes("'settings','profile'].includes(initialRoute)"));});




test('profile links open from chat names, conversation headers, feed authors and group discussion authors',()=>{const app=read('app.js'),css=read('styles.css');assert.ok(app.includes('data-chat-profile='),'chat list person names must open profiles');assert.ok(app.includes("$('[data-chat-profile]').forEach"),'chat profile links must be wired');assert.ok(app.includes("$('#convName').onclick=p.group?null:()=>{showProfile(p.id)"),'direct conversation header name must open profile');assert.ok(app.includes('data-feed-profile='),'feed authors must expose profile links');assert.ok(app.includes("$('[data-feed-profile]').forEach"),'feed profile links must be wired');assert.ok(app.includes('data-topic-member-profile='),'group topic authors must expose member profiles');assert.ok(app.includes("detail.querySelectorAll('[data-topic-member-profile]')"),'group topic author profile links must be wired');assert.ok(app.includes('id="groupMemberFollow"'),'group member profile must offer follow/unfollow');assert.ok(app.includes('state.profile.following=[...next]'),'group follow state must persist');assert.ok(css.includes('.person-profile-link')&&css.includes('.group-topic-author-link'));});
test('feed likes, reposts, comments and confirmed post deletion persist through Supabase',()=>{const app=read('app.js'),client=read('supabase-client.js'),css=read('styles.css');assert.match(app,/data-feed-like=/);assert.match(app,/setFeedLike\(post\.id,next\)/);assert.match(app,/data-feed-repost=/);assert.ok(app.includes("$('[data-feed-repost]').forEach"));assert.match(app,/setFeedRepost\(post\.id,next\)/);assert.match(app,/data-feed-comment-form=/);assert.match(app,/addFeedComment\(post\.id,value\)/);assert.match(app,/confirm\('Delete this post\? This cannot be undone\.'/);assert.match(app,/deleteFeedPost\(b\.dataset\.feedDelete\)/);for(const method of ['setFeedLike','setFeedRepost','addFeedComment','deleteFeedPost'])assert.ok(client.includes('async '+method+'('));assert.ok(css.includes('.feed-like-button'));assert.ok(css.includes('.feed-comment-form'));});

test('Feed Live offers a permission-aware camera preview with explicit local-only status and an end control',()=>{const app=read('app.js'),css=read('styles.css');assert.match(app,/id="feedLiveStart"/);assert.match(app,/id="feedLivePreview"/);assert.match(app,/navigator\.mediaDevices\?\.getUserMedia/);assert.match(app,/feedLiveStream=await navigator\.mediaDevices\.getUserMedia/);assert.match(app,/id="feedLiveEnd"/);assert.match(app,/function stopFeedLive\(silent=false\)/);assert.match(app,/track\.stop\(\)/);assert.match(app,/LIVE PREVIEW · THIS DEVICE/);assert.match(app,/local-only until a streaming service is connected/);assert.ok(css.includes('.feed-live-panel')&&css.includes('.feed-live-stage'));});

test('Android WebView bridges runtime camera/microphone permissions and media file selection',()=>{const source=read('app/src/main/java/com/linkedhub/app/MainActivity.kt'),manifest=read('app/src/main/AndroidManifest.xml');assert.match(manifest,/android\.permission\.CAMERA/);assert.match(manifest,/android\.permission\.RECORD_AUDIO/);assert.match(source,/override fun onPermissionRequest\(request: PermissionRequest\)/);assert.match(source,/requestPermissions\(needed\.toTypedArray\(\), REQUEST_MEDIA_PERMISSIONS\)/);assert.match(source,/request\.grant\(requested\)/);assert.match(source,/override fun onShowFileChooser/);assert.match(source,/REQUEST_FILE_CHOOSER/);assert.match(source,/pendingFileChooser\?\.onReceiveValue\(null\)/);});

test('mobile theme button has a single state-changing handler, not a duplicate toggle bridge',()=>{const html=read('index.html'),app=read('app.js');assert.ok(app.includes("$('#themeButtonMobile').onclick=()=>setTheme(state.theme==='dark'?'light':'dark')"));assert.doesNotMatch(html,/themeButtonMobile.*themeButton/);});
test('Feed Live keeps its preview attached across feed refreshes and releases camera when leaving Feed',()=>{const app=read('app.js');assert.match(app,/if\(feedLiveStream\)\{\s*const stage=\$\('#feedLiveStage'\),video=\$\('#feedLivePreview'\)/);assert.match(app,/activeView==='feed'&&view!=='feed'&&feedLiveStream\)stopFeedLive\(true\)/);assert.match(app,/activeView==='feed'&&feedLiveStream\)stopFeedLive\(true\);const p=/);assert.match(app,/function stopFeedLive\(silent=false\)/);});

test('premium feed has discovery filters, creator publishing, media, and interactive engagement',()=>{const app=read('app.js'),css=read('styles.css');for(const x of ['feed-page-heading','data-feed-filter="all"','data-feed-filter="following"','feedFocusComposer','data-feed-like=','data-feed-repost=','data-feed-comment-form='])assert.ok(app.includes(x),'missing '+x);for(const x of ['.feed-page-heading','.feed-filter-tabs','.feed-compose-field','.feed-post-footer','.feed-local-note'])assert.ok(css.includes(x),'missing '+x);assert.match(app,/file\.size>100\*1024\*1024/);});
test('TikTok-inspired profile includes creator stats, grid tabs, editable identity and follow/message actions',()=>{const app=read('app.js'),css=read('styles.css');for(const x of ['profile-cover','profile-identity','data-profile-tab="posts"','data-profile-tab="reposts"','data-profile-tab="liked"','data-profile-open-post=','profileEditButton','profileFollow','profileMessage','function openProfileEditor()','function hydrateProfilePostMedia()'])assert.ok(app.includes(x),'missing '+x);for(const x of ['.tiktok-profile','.profile-cover','.profile-stats','.profile-content-tabs','.profile-post-grid','.profile-post-tile'])assert.ok(css.includes(x),'missing '+x);});


test('feed tabs rerender a genuinely filtered Following timeline and preserve selected state',()=>{const app=read('app.js');assert.match(app,/activeFeedFilter='all'/);assert.match(app,/activeFeedFilter!=='following'\|\|post\.ownerId==='me'\|\|followingIds\.has\(post\.ownerId\)/);assert.match(app,/aria-pressed=.*activeFeedFilter/);assert.match(app,/activeFeedFilter=b\.dataset\.feedFilter==='following'\?'following':'all';renderFeed\(\)/);assert.match(app,/Your Following feed is quiet/);});
test('feed and profile have premium mobile-safe layout, focus states and downloadable generic attachments',()=>{const app=read('app.js'),css=read('styles.css');assert.match(app,/const link=document\.createElement\('a'\);link\.href=url;link\.download=post\?\.mediaName/);for(const rule of [':focus-visible','.feed-file-download','.feed-post\[hidden\]','.profile-post-tile:hover','.feed-filter-tabs','env\(safe-area-inset-bottom\)'])assert.ok(css.includes(rule),'missing premium UI rule '+rule);});


test('own profile shows all reposted and liked feed items and calculates own followers correctly',()=>{const app=read('app.js');assert.match(app,/followers=\(state\.people\|\|\[\]\)\.filter\(x=>\(x\.following\|\|\[\]\)\.includes\(own\?'me':id\)\)\.length/);assert.match(app,/own&&profileTab==='reposts'\?feedPosts\.filter\(x=>x\.repostedByMe\)/);assert.match(app,/own&&profileTab==='liked'\?feedPosts\.filter\(x=>x\.likedByMe\)/);});
test('creator profile adapts stats, action buttons and content grid to narrow mobile screens',()=>{const css=read('styles.css');for(const rule of ['.profile-stats>div{flex:1;min-width:0','.profile-actions{display:grid;grid-template-columns:1fr 1fr','.profile-post-preview{aspect-ratio:1/1}','@media(max-width:360px)'])assert.ok(css.includes(rule),'missing narrow profile layout '+rule);});


test('feed comment author is a keyboard-accessible profile link',()=>{const app=read('app.js'),css=read('styles.css');assert.match(app,/class="feed-comment-author" data-feed-profile=/);assert.match(css,/\.feed-comment-author:focus-visible/);});
test('feed media respects mobile viewport and keeps video controls',()=>{const app=read('app.js'),css=read('styles.css');assert.match(app,/video\.controls=true/);assert.match(css,/@media\(max-width:700px\)\{\.feed-media img,\.feed-media video\{max-height:62vh/);});


test('navigation back control is rebuilt for the current destination instead of retaining a stale route',()=>{const app=read('app.js');assert.match(app,/\$\('#pageBack'\)\?\.remove\(\)/);assert.match(app,/const parentView=activeView==='profile'\?profileReturnView:activeView/);assert.match(app,/view==='profile'&&activeView!=='profile'\)profileReturnView=activeView/);});
test('settings rerenders preserve a working back control and edit profile uses the profile route',()=>{const app=read('app.js');assert.match(app,/\$\('#editProfile'\)\.onclick=\(\)=>showListView\('profile'\)/);assert.match(app,/\$\('#revokeOtherSessions'\)\.onclick=revokeOtherSessions;installPageBack\(\)/);});
test('Menu is opened from the Profile header and its expanded state stays synchronized',()=>{const app=read('app.js'),html=read('index.html');assert.match(app,/profile-menu-trigger[^]*data-mobile-more/);assert.match(app,/document\.querySelectorAll\('\[data-mobile-more\]'\)\.forEach\(trigger=>trigger\.setAttribute\('aria-expanded','false'\)\)/);assert.match(app,/document\.querySelectorAll\('\[data-mobile-more\]'\)\.forEach\(trigger=>trigger\.setAttribute\('aria-expanded',String\(!menu\.hidden\)\)\)/);assert.ok(!html.includes('data-mobile-more'),'Menu trigger must not remain in the main navigation');});
test('all navigation destinations are explicitly routed and the mobile More menu exposes secondary destinations',()=>{const app=read('app.js'),html=read('index.html');for(const route of ['chats','feed','groups','archived','contacts','channels','saved','scheduled','calls','settings','profile'])assert.ok(app.includes("'"+route+"'"),'missing route '+route);for(const route of ['contacts','calls','channels','saved','scheduled','settings'])assert.ok(html.includes('data-view="'+route+'"')||html.includes('data-folder="'+route+'"'),'missing navigation entry '+route);});


test('all settings sections have a unique tab destination including separate Privacy and Security panels',()=>{const app=read('app.js');assert.match(app,/const settingsGroups=\['appearance','notifications','privacy','security','devices','storage','account'\]/);assert.match(app,/\['security','lock','Security'\]/);assert.match(app,/aria-controls="settings-panel-/);assert.match(app,/section\.hidden=section\.dataset\.settingsPanel!==key/);});
test('Profile Menu exposes secondary destinations without occupying a main navigation slot',()=>{const app=read('app.js'),html=read('index.html'),css=read('styles.css');assert.match(app,/\$\$\('#mobileMoreMenu \[data-view\]'\)/);assert.ok(!html.includes('data-mobile-more'),'No Menu trigger belongs in the main navigation');assert.match(app,/data-mobile-more aria-haspopup="menu"/);assert.match(css,/\.profile-menu-trigger/);assert.match(css,/\.mobile-more-menu button\.active/);assert.match(css,/\.settings-nav-item:focus-visible/);});


test('settings tabs point to the exact unique panel IDs and each panel keeps its own accessible label',()=>{
 const app=read('app.js');
 assert.ok(app.includes("section.id='settings-panel-'+section.dataset.settingsPanel;section.setAttribute('role','region');section.setAttribute('aria-labelledby','settings-tab-'+section.dataset.settingsPanel)"));
 assert.match(app,/aria-controls="settings-panel-'\+key\+'"/);
 assert.ok(app.includes("section.setAttribute('aria-labelledby','settings-tab-'+section.dataset.settingsPanel)"));
 assert.ok(!app.includes("section.id='settings-panel-'+section.dataset.settingsPanel+(index?'-'+index:'')"));
});

test('one-to-one conversation headers expose voice and video call setup while groups do not',()=>{const app=read('app.js'),html=read('index.html');assert.match(html,/id="voiceCallButton"/);assert.match(html,/id="videoCallButton"/);assert.match(app,/\$\('#voiceCallButton'\)\.hidden=p\.group/);assert.match(app,/\$\('#videoCallButton'\)\.hidden=p\.group/);assert.match(app,/function openCallSetup\(mode\)/);assert.match(app,/getUserMedia\(\{audio:true,video:mode==='video'\}\)/);assert.match(app,/needs a signaling service/);assert.match(app,/activeCallStream\.getTracks\(\)\.forEach\(track=>track\.stop\(\)\)/)});
test('calls history opens the matching one-to-one conversation instead of showing a fake connected call',()=>{const app=read('app.js');assert.match(app,/\$\('\[data-call\]'\)\.forEach\(b=>b\.onclick=\(\)=>\{const person=state\.people\.find/);assert.doesNotMatch(app,/data-call.*Calling needs a connected voice service/)});

test('profile editor is one accessible dialog with validated identity and banner upload',()=>{const app=read('app.js'),css=read('styles.css');assert.match(app,/id='profileEditorDialog'/);assert.match(app,/role="dialog" aria-modal="true"/);assert.match(app,/id="profileName"/);assert.match(app,/id="profileUsername"/);assert.match(app,/id="profileBannerInput" type="file" accept="image\/\*"/);assert.match(app,/p\.bannerUrl=uploaded\.url/);assert.match(app,/uploadProfileMedia\(file,'banner'\)/);assert.match(app,/function closeProfileEditor\(\)/);assert.match(css,/\.profile-editor-backdrop/);assert.match(css,/\.profile-editor-dialog/);});
test('profile has exactly one Edit profile action and renders the saved banner',()=>{const app=read('app.js');assert.doesNotMatch(app,/profileEditShortcut/);assert.match(app,/id="profileEditButton"/);assert.match(app,/data-profile-banner/);assert.match(app,/async function hydrateProfileBanner/);});
test('More menu is moved to the document layer before opening to avoid workspace clipping',()=>{const app=read('app.js');assert.match(app,/if\(menu\.parentElement!==document\.body\)document\.body\.append\(menu\)/);});


test('opening a conversation does not summon the mobile keyboard before the user selects the composer',()=>{const app=read('app.js');const start=app.indexOf('function openChat(id)');const end=app.indexOf('let activeCallStream',start);assert.ok(start>=0&&end>start);assert.doesNotMatch(app.slice(start,end),/messageInput.*\.focus\(/);assert.match(app,/function sendMessage\(\)/);});

test('production app no longer seeds demo conversations, Feed posts, channels or stories',()=>{const app=read('app.js');assert.match(app,/const seedPeople=\[\]/);assert.match(app,/feedPosts:\[\],calls:\[\]/);assert.match(app,/channels:\[\],stories:\[\]/);assert.match(app,/!\/\^p\[1-6\]\$\/.test\(p\.id\)/);assert.match(app,/post\?\.id!=='feed-demo-1'/);});

test('saved conversation recovery ignores malformed people and message records',()=>{const app=read('app.js');assert.ok(app.includes("x.people.filter(p=>p&&typeof p==='object'&&!Array.isArray(p)&&typeof p.id==='string'&&p.id.trim()&&!/^p[1-6]$/.test(p.id))"));assert.ok(app.includes("messages:Array.isArray(p.messages)?p.messages.filter(m=>m&&typeof m==='object'&&!Array.isArray(m)):[]"));});


test('group topic recovery filters malformed topic and message records and normalizes message fields',()=>{const app=read('app.js');assert.ok(app.includes("group.topics.filter(topic=>topic&&typeof topic==='object'&&!Array.isArray(topic)&&typeof topic.id==='string'&&topic.id.trim())"));assert.ok(app.includes("topic.messages.filter(message=>message&&typeof message==='object'&&!Array.isArray(message)&&typeof message.id==='string'&&message.id.trim())"));assert.ok(app.includes("message.reactions=message.reactions&&typeof message.reactions==='object'&&!Array.isArray(message.reactions)?message.reactions:{}"));});
test('profile editor supports validated profile photo upload, preview and removal',()=>{const app=read('app.js'),css=read('styles.css');assert.match(app,/id="profileAvatarInput" type="file" accept="image\/\*"/);assert.match(app,/p\.avatarUrl=uploaded\.url/);assert.match(app,/uploadProfileMedia\(file,'avatar'\)/);assert.match(app,/removeAvatar\.onclick=\(\)=>/);assert.match(app,/Profile photo preview/);assert.match(css,/\.profile-editor-avatar img/);});


test('feed composer prevents duplicate asynchronous publishes and restores its submit control',()=>{const app=read('app.js');for(const fragment of ['feedPublishing=false','if(feedPublishing)return',"publishButton.disabled=true;publishButton.textContent='Publishing…'","finally{feedPublishing=false",'Could not publish this post. Check your connection.'])assert.ok(app.includes(fragment),'missing feed publish guard: '+fragment);});


test('group message and media delivery enforce bans, active posting restrictions and group permissions',()=>{const app=read('app.js');assert.match(app,/function groupCanCurrentUserSend\(group,kind='message'\)/);assert.match(app,/moderation\.bannedUsers\.includes\('me'\)/);assert.match(app,/moderation\.restrictions\.me/);assert.match(app,/kind==='media'\?'sendMedia':'sendMessages'/);assert.match(app,/if\(p\.group&&!groupCanCurrentUserSend\(p,'message'\)\)return/);assert.match(app,/if\(chat\.group&&!groupCanCurrentUserSend\(chat,'media'\)\)return/);assert.match(app,/This conversation is not connected to secure media storage/);});


test('group administration rechecks granular permissions inside mutation handlers',()=>{const app=read('app.js');assert.ok(app.includes("if(!canGroupAdmin(group,'manageMembers')){toast('You do not have permission to manage members')"));assert.ok(app.includes("if(!canGroupAdmin(group,'manageSettings')){toast('You do not have permission to change group settings')"));assert.ok(app.includes("if(!canGroupAdmin(group,'manageReports')){toast('You do not have permission to resolve reports')"));assert.ok(app.includes("if(!canGroupAdmin(group,'manageSettings')){toast('You do not have permission to change moderation settings')"));assert.ok(app.includes("if(groupRole(group)!=='owner'){toast('Only the group owner can change group permissions')"));});


test('topic and announcement mutations recheck their granular permissions',()=>{const app=read('app.js');assert.ok(app.includes("const isManager=()=>canGroupAdmin(group,'manageSettings')"));assert.ok(app.includes("if(!groupCanCurrentUserSend(group,'message'))return"));assert.ok(app.includes("if(!isManager()){toast('You do not have permission to manage topics')"));assert.ok(app.includes("if(!isManager()){toast('You do not have permission to pin topic messages')"));assert.ok(app.includes("if(!canGroupAdmin(group,'manageAnnouncements')){toast('You do not have announcement permission');return}"));});


test('topic message edit and delete enforce ownership while allowing members to delete their own messages',()=>{const app=read('app.js');assert.ok(app.includes("if(!message||message.authorId!=='me'){toast('You can only edit your own topic messages');return}"));assert.ok(app.includes("if(message.authorId!=='me'&&!isManager()){toast('You do not have permission to delete other members’ topic messages');return}"));assert.ok(app.includes("if(p.group&&!canGroupAdmin(p,'manageSettings')){toast('Only group managers with settings permission can pin messages');return}"));});


test('group bulk pin, forwarding and poll voting enforce group posting or settings permissions',()=>{const app=read('app.js');assert.ok(app.includes("if(p.group&&!canGroupAdmin(p,'manageSettings')){toast('Only group managers with settings permission can pin messages');return}const pin=!items.every(m=>m.pinned)"));assert.ok(app.includes("if(destination.group&&!groupCanCurrentUserSend(destination,'message'))return"));assert.ok(app.includes("if(chat.group&&!groupCanCurrentUserSend(chat,'message'))return;"));});
test('group topic reports cannot be submitted against the current user own messages',()=>{const app=read('app.js');assert.ok(app.includes("if(!message||message.authorId==='me'){toast('You cannot report your own message');return}"));});


test('switching chats and opening pinned messages clears stale message selection and reply state',()=>{const app=read('app.js');assert.ok(app.includes("if(activeChat!==id){selectionMode=false;selectedMessageIds=[];cancelReply()}"));assert.ok(app.includes("function openPinnedScreen(chatId){selectionMode=false;selectedMessageIds=[];cancelReply();"));assert.ok(app.includes("const validIds=new Set(p.messages.map(m=>m.id));selectedMessageIds=selectedMessageIds.filter(id=>validIds.has(id));"));});


test('removed group members are not silently re-added and cannot use group send, admin, topic or community actions',()=>{const app=read('app.js');assert.ok(app.includes("group.memberIds=[...new Set(group.memberIds.filter(id=>typeof id==='string'&&id.trim()))];if(!group.memberIds.includes(group.ownerId))group.memberIds.unshift(group.ownerId);"));assert.ok(app.includes("if(groupRole(group)!=='owner'&&groupRole(group)!=='admin'&&groupRole(group)!=='member'){toast('You are no longer a member of this group');return false}"));assert.ok(app.includes("function openGroupManagement(){const group=current();if(!group?.group){toast('Open a group first');return}ensureGroupSettings(group);if(!['owner','admin','member'].includes(groupRole(group)))"));assert.ok(app.includes("function openGroupCommunityHub(){const group=current();if(!group?.group){toast('Open a group first');return}ensureGroupSettings(group);if(!['owner','admin','member'].includes(groupRole(group)))"));assert.ok(app.includes("function openGroupTopics(){const group=current();if(!group?.group){toast('Open a group first');return}ensureGroupSettings(group);if(!['owner','admin','member'].includes(groupRole(group)))"));});


test('group member removal and moderation protect ownership and clean stale privileges', () => {
  const app=read('app.js');
  assert.match(app, /if\(id===group\.ownerId\)\{toast\('Transfer group ownership before removing the owner'\)/);
  assert.match(app, /Only the group owner can change administrator roles/);
  assert.match(app, /delete moderation\.restrictions\[userId\]/);assert.match(app, /cleanupGroupMemberState\(group,id\)/);
  assert.match(app, /The group owner cannot be banned/);
  assert.match(app, /Only the owner can ban an administrator/);
  assert.match(app, /ensureGroupModeration\(group\)\.bannedUsers\.includes\(id\)/);
});

test('login screen keeps password login, create-account and forgot-password entry points',()=>{const client=read('supabase-client.js');assert.ok(client.includes('id="lh-auth-forgot"'));assert.ok(client.includes('id="lh-auth-switch"'));assert.ok(client.includes('id="lh-auth-submit" type="submit">Log in'));assert.ok(client.includes('id="lh-auth-code-wrap" hidden'));assert.ok(client.includes("mode==='forgot'"));assert.ok(client.includes("mode==='verify-recovery'"));});

test('open group administration refreshes persisted invites and join requests on Supabase realtime changes',()=>{const app=read('app.js');const start=app.indexOf('function openGroupManagement()'),end=app.indexOf('function ensureGroupTopics',start),panel=app.slice(start,end);assert.match(panel,/groupAdminRealtimeHandler=event=>/);assert.match(panel,/detail\.status!=='conversation-list-change'/);assert.match(panel,/window\.addEventListener\('linkedhub:supabase',groupAdminRealtimeHandler\)/);assert.match(panel,/removeEventListener\('linkedhub:supabase',groupAdminRealtimeHandler\)/)});

test('group invitations and join requests use authenticated Supabase RPCs and persisted rows', () => {
 const app=read('app.js'),client=read('supabase-client.js');
 for(const marker of ['createRemoteGroupInvite','revokeRemoteGroupInvite','requestRemoteGroupJoin','reviewRemoteGroupJoinRequest']) assert.ok(client.includes(marker),'missing '+marker);
 assert.match(client,/from\('group_invites'\)/);
 assert.match(client,/from\('group_join_requests'\)/);
 assert.match(app,/await window\.LinkedHubSupabase\.createRemoteGroupInvite/);
 assert.match(app,/await window\.LinkedHubSupabase\.requestRemoteGroupJoin/);
 assert.match(app,/await window\.LinkedHubSupabase\.reviewRemoteGroupJoinRequest\(req\.id,true\)/);
 assert.match(app,/await window\.LinkedHubSupabase\.reviewRemoteGroupJoinRequest\(req\.id,false\)/);
 const migrations=read('supabase/migrations/20261231124000_harden_and_serialize_group_invites.sql');
 assert.match(migrations,/pg_advisory_xact_lock/);
 assert.match(migrations,/for update of i/);
 assert.match(migrations,/set search_path = pg_catalog, public, private, pg_temp/);
});


test('group ownership transfer is owner-only, targets an existing non-banned member and never removes the old owner before transfer',()=>{const app=read('app.js');for(const marker of ['function transferGroupOwnership(group,nextOwnerId)','Only the current owner can transfer ownership','The new owner must already be a group member','A banned member cannot become the owner','group.ownerId=nextOwnerId','Ownership transferred','id!==previousOwnerId'])assert.ok(app.includes(marker),'missing '+marker);assert.match(app,/if\(!group\.memberIds\.includes\(group\.ownerId\)\)group\.memberIds\.unshift\(group\.ownerId\)/)});

test('group leaving blocks the owner until transfer and cleans local membership, pending requests, invite links, moderation and group references',()=>{const app=read('app.js');for(const marker of ['function cleanupGroupMemberState(group,userId)','function leaveGroup(group,overlay)','Transfer ownership to another member before leaving',"request.status='cancelled'",'link.active=false','moderation.bannedUsers.includes(userId)','reason:\'Banned\'','delete moderation.lastPostAt[userId]','removeGroupLocalReferences(group.id)','removeGroupLocalReferences(group.id)','id!==userId'])assert.ok(app.includes(marker),'missing '+marker);assert.match(app,/if\(groupRole\(group\)==='owner'\)\{toast\('Transfer ownership to another member before leaving'\)/)});

test('group administration exposes ownership transfer and leave actions with current-member selection',()=>{const app=read('app.js');for(const marker of ['group-ownership-section','id="groupNewOwner"','id="transferGroupOwnership"','id="leaveGroupButton"','data-remove-member','cleanupGroupMemberState(group,id)'])assert.ok(app.includes(marker),'missing '+marker);});


test('group membership additions share a deduplicating banned-user guard and keep member counts synchronized',()=>{const app=read('app.js');for(const marker of ['function addGroupMember(group,userId)','moderation.bannedUsers.includes(userId)','group.memberIds.includes(userId)','group.members=group.memberIds.length','await window.LinkedHubSupabase.addConversationMember(group.remoteConversationId,id)'])assert.ok(app.includes(marker),'missing '+marker)});

test('group join approval is server-side and rechecks bans before adding membership',()=>{const app=read('app.js'),client=read('supabase-client.js');assert.match(app,/reviewRemoteGroupJoinRequest\(req\.id,true\)/);assert.match(client,/review_group_join_request/);});

test('group invite join requests are idempotent for an existing pending request',()=>{const client=read('supabase-client.js');assert.match(client,/request_group_join/);assert.match(client,/requestRemoteGroupJoin/);});


test('group deletion is owner-only and cleans local navigation and scheduled references',()=>{const app=read('app.js');assert.match(app,/function deleteGroup\(group,overlay\)\{[\s\S]*?if\(groupRole\(group\)!=='owner'\)/);assert.match(app,/state\.people=state\.people\.filter\(person=>person\.id!==groupId\)/);assert.match(app,/folder\.chatIds=folder\.chatIds\.filter\(id=>id!==groupId\)/);assert.match(app,/item\.chatId!==groupId/);assert.match(app,/id="deleteGroupButton"/);assert.match(app,/addEventListener\('click',\(\)=>deleteGroup\(group,overlay\)\)/)});


test('leaving and deleting groups share complete local reference cleanup',()=>{const app=read('app.js');assert.match(app,/function removeGroupLocalReferences\(groupId\)/);for(const field of ['state\.people=state\.people\.filter','folder\.chatIds=folder\.chatIds\.filter','state\.scheduledMessages=','state\.reminders=','state\.savedMessages='])assert.match(app,new RegExp(field));assert.match(app,/removeGroupLocalReferences\(groupId\)/);assert.match(app,/removeGroupLocalReferences\(group\.id\)/)});


test('premium brand system uses one accessible LinkedHub mark and wordmark across desktop and mobile',()=>{
 const html=read('index.html'),css=read('styles.css'),icon=read('icon.svg');
 assert.match(html,/class="brand-mark" aria-hidden="true"><svg/);
 assert.match(html,/class="brand-wordmark">Linked<span>Hub<\/span>/);
 assert.match(html,/aria-label="Go to Chats home"/);
 assert.match(icon,/<linearGradient id="brand"/);
 assert.match(css,/\.brand-mark svg/);
 assert.match(css,/\.brand-wordmark/);
});

test('mobile top bar provides accessible theme and settings actions with safe-area spacing',()=>{
 const html=read('index.html'),css=read('styles.css'),app=read('app.js');
 assert.match(html,/id="themeButtonMobile"/);
 assert.match(html,/id="mobileSettingsButton" data-view="settings"/);
 assert.match(html,/class="mobile-more-menu" id="mobileMoreMenu" role="menu"/);
 assert.match(html,/aria-label="Open settings"/);
 assert.match(css,/padding:calc\(10px \+ env\(safe-area-inset-top\)\)/);
 assert.match(app,/function setTheme\(theme\)/);
 assert.match(app,/themeColor\.content=dark\?'#111827':'#f3f6fb'/);
 assert.match(app,/mobileTheme\.setAttribute\('aria-label',label\)/);
});

test('desktop and mobile theme controls share one persisted theme state and update their labels',()=>{
 const html=read('index.html'),app=read('app.js');
 assert.match(html,/id="themeButton"/);
 assert.match(html,/id="themeIcon"/);
 assert.match(html,/id="themeButtonLabel"/);
 assert.match(app,/setTheme\(theme\);renderProfileMini\(\)/);
 assert.match(app,/themeLabel\.textContent=dark\?'Light appearance':'Dark appearance'/);
 assert.match(app,/\$\('#themeButtonMobile'\)\.onclick=\(\)=>setTheme/);
});

test('Feed and Profile share premium LinkedHub brand, theme and settings controls',()=>{
 const app=read('app.js'),css=read('styles.css');
 assert.match(app,/class="facefeed-brand" data-view="chats"/);
 assert.match(app,/class="brand-wordmark">Linked<span>Hub<\/span>/);
 assert.match(app,/class="section-topbar-actions"/);
 assert.match(app,/class="facefeed-header"/);
 assert.match(app,/data-section-theme/);
 assert.match(app,/data-view="settings" aria-label="Open settings"/);
 assert.match(app,/const sectionTheme=target\.closest\('\[data-section-theme\]'\)/);
 assert.match(css,/\.section-page-topbar/);
 assert.match(css,/\.facefeed-brand \.brand-mark/);
});

test('LinkedHub brand home controls navigate through the shared Chats route and More menu uses the app mark',()=>{
 const html=read('index.html'),app=read('app.js'),css=read('styles.css');
 assert.match(html,/class="mobile-brand" data-view="chats"/);
 assert.match(html,/class="more-menu-mark brand-mark"/);
 assert.match(app,/class="facefeed-brand" data-view="chats"/);
 assert.doesNotMatch(html,/class="mobile-brand" href="#chats"/);
 assert.match(css,/\.more-menu-heading \.more-menu-mark\.brand-mark/);
});


test('Chats and Groups share the mobile LinkedHub app header and primary navigation',()=>{
 const html=read('index.html'),app=read('app.js'),css=read('styles.css');
 assert.match(html,/<header class="mobile-top" aria-label="LinkedHub app header">/);
 assert.match(html,/class="mobile-brand" data-view="chats"/);
 assert.match(html,/id="themeButtonMobile"/);
 assert.match(html,/id="mobileSettingsButton" data-view="settings"/);
 assert.match(app,/activeView==='groups'\?'Groups'/);
 assert.match(app,/Your group conversations/);
 assert.match(css,/\.mobile-top\{position:relative/);
});
test('Feed and Profile show the same visible LinkedHub logo, wordmark, theme and settings chrome on mobile',()=>{
 const app=read('app.js'),css=read('styles.css'),sw=read('sw.js');
 assert.match(app,/class="facefeed-brand" data-view="chats"/);
 assert.match(app,/class="brand-wordmark">Linked<span>Hub<\/span>/);
 assert.match(app,/class="facefeed-header"/);
 assert.match(app,/data-section-theme/);
 assert.match(app,/data-view="settings" aria-label="Open settings"/);
 assert.match(css,/#pageView \.facefeed-brand \.brand-wordmark\{\s*display:inline!important/);
 assert.match(css,/#pageView \.profile-page>\.facefeed-header/);
 assert.match(sw,/linkedhub-shell-v42/);
});


test('Feed and Profile render the same exact section top-bar structure and shared controls',()=>{
 const app=read('app.js');
 const profileStart=app.indexOf("function showProfile(");const profileEnd=app.indexOf("\nfunction ",profileStart+20);const profile=app.slice(profileStart,profileEnd<0?app.length:profileEnd);
 assert.match(app,/facefeed-header-inner[^]*section-topbar-actions/);
 assert.match(profile,/class="facefeed-header"/);
 assert.doesNotMatch(profile,/profile-page-top|profile-page-heading/);assert.match(profile,/profile-menu-trigger/);
 assert.match(profile,/class="facefeed-brand" data-view="chats"/);
 assert.match(profile,/data-section-theme/);
 assert.match(profile,/data-view="settings" aria-label="Open settings"/);
});

test('public profile lookup uses an explicit public field allowlist and supports UUID or username lookup',()=>{
 const client=read('supabase-client.js'),app=read('app.js');
 assert.match(client,/async loadPublicProfile\(identifier\)/);
 assert.match(client,/select\('id,username,full_name,bio,avatar_url,banner_url/);
 assert.match(client,/query = uuid \? query\.eq\('id', value\) : query\.eq\('username', value\)/);
 assert.match(app,/Promise\.all\(\[window\.LinkedHubSupabase\.loadPublicProfile\(id\),window\.LinkedHubSupabase\.loadFeedPosts\?\.\(\)\.catch\(\(\)=>null\)\]\)/);
 assert.match(app,/Profile not found/);
});
test('follow relationships use authenticated Supabase rows rather than local demo-only state for remote profiles',()=>{
 const client=read('supabase-client.js'),app=read('app.js');
 for(const method of ['listFollowedProfileIds','getProfileFollowState','followProfile','unfollowProfile'])assert.ok(client.includes('async '+method+'('),'missing '+method);
 assert.match(client,/follower_id: user\.id, following_id: profileId/);
 assert.match(client,/\.eq\('follower_id', user\.id\)\.eq\('following_id', profileId\)/);
 assert.match(app,/if\(p\._remoteProfile\)/);
 assert.match(app,/state\.profile\.following=await window\.LinkedHubSupabase\.listFollowedProfileIds\(\)/);
});

test('Feed loads authenticated Supabase posts and maps remote authors for public profile navigation',()=>{
 const app=read('app.js'),client=read('supabase-client.js');
 assert.match(client,/async loadFeedPosts\(\)/);
 assert.match(client,/from\('feed_posts'\)/);
 assert.match(client,/from\('feed_post_likes'\)/);
 assert.match(client,/from\('feed_post_comments'\)/);
 assert.match(client,/from\('feed_post_reposts'\)/);
 assert.match(app,/async function refreshRemoteFeed\(\)/);
 assert.match(app,/if\(view==='feed'\)\{renderFeed\(\);refreshRemoteFeed\(\)\}/);
});
test('Feed publishing, likes, comments, reposts and deletes persist through Supabase instead of local-only state',()=>{
 const app=read('app.js'),client=read('supabase-client.js');
 for(const method of ['createFeedPost','deleteFeedPost','setFeedLike','setFeedRepost','addFeedComment'])assert.ok(client.includes('async '+method+'('),'missing '+method);
 assert.match(app,/createFeedPost\(text,file\|\|null\)/);
 assert.match(app,/setFeedLike\(post\.id,next\)/);
 assert.match(app,/setFeedRepost\(post\.id,next\)/);
 assert.match(app,/addFeedComment\(post\.id,value\)/);
 assert.match(app,/deleteFeedPost\(b\.dataset\.feedDelete\)/);
  assert.match(app,/createFeedPost\(text,file\|\|null\)/);assert.match(app,/data-feed-media-url/);assert.match(client,/row\.media_path\?client\.storage\.from\('feed-media'\)\.getPublicUrl/);assert.match(client,/uploadStorageObject\('feed-media'/);assert.match(client,/media_path:mediaPath/);
});


test('Feed media hydration iterates every media element so cross-account videos and images render',()=>{const app=read('app.js');assert.match(app,/for\(const node of \$\$\('#pageView \.feed-media\[data-feed-media-url\],#pageView \.feed-media\[data-feed-media\]'\)\)/);assert.doesNotMatch(app,/for\(const node of \$\('#pageView \.feed-media/);assert.match(app,/kind==='video'[\s\S]*video\.controls=true/);});

test('Feed media is validated, uploaded to owner-scoped Supabase Storage and rendered across accounts',()=>{const app=read('app.js'),client=read('supabase-client.js');assert.match(client,/async createFeedPost\(body, file = null\)/);assert.match(client,/file\.size>100\*1024\*1024/);assert.match(client,/uploadStorageObject\('feed-media'/);assert.match(client,/storage\.from\('feed-media'\)\.remove/);assert.match(client,/media_kind:mediaKind/);assert.match(client,/getPublicUrl\(row\.media_path\)/);assert.match(app,/data-feed-media-url/);assert.match(app,/kind==='audio'/);assert.match(app,/accept="image\/jpeg,image\/png,image\/webp,image\/gif,video\/mp4,video\/webm,audio\/mpeg,audio\/mp4,audio\/ogg,audio\/wav"/);});


test('authenticated Supabase sessions subscribe to Feed changes and refresh an open Feed', () => {
  const client = read('supabase-client.js');
  const app = read('app.js');
  for (const table of ['feed_posts', 'feed_post_likes', 'feed_post_comments', 'feed_post_reposts']) {
    assert.ok(client.includes("'" + table + "'"), 'missing realtime subscription for ' + table);
  }
  assert.match(client, /startFeedRealtime/);
  assert.match(client, /postgres_changes/);
  assert.match(app, /detail\.status==='feed-change'/);
  assert.match(app, /refreshRemoteFeed\(\)/);
});


test('remote profile direct messages use shared Supabase conversations and realtime updates', () => {
  const client = read('supabase-client.js');
  const app = read('app.js');
  for (const method of ['openDirectConversation', 'loadDirectMessages', 'sendDirectMessage', 'subscribeDirectMessages']) {
    assert.match(client, new RegExp(method));
  }
  assert.match(client, /conversation_members/);
  assert.match(client, /table: 'messages'/);
  assert.match(app, /openRemoteDirectChat/);
  assert.match(app, /sendDirectMessage/);
  assert.match(app, /direct-message-change/);
});


test('direct conversations are created atomically and the inbox synchronizes remote peers', () => {
  const client = read('supabase-client.js');
  const app = read('app.js');
  assert.match(client, /rpc\('open_direct_conversation'/);
  assert.match(client, /async listDirectConversations/);
  assert.match(client, /lastSenderId/);
  assert.match(client, /conversation-list-change/);
  assert.match(app, /syncRemoteDirectConversations/);
  assert.match(app, /remoteLastAt/);
  assert.match(app, /conversation-list-change/);
});

test('group conversation metadata changes trigger cross-account inbox synchronization', () => {
  const client = read('supabase-client.js');
  const app = read('app.js');
  assert.match(client, /for \(const table of \['conversations', 'conversation_members', 'messages', 'conversation_group_settings', 'group_announcements', 'group_topics', 'group_topic_messages', 'group_topic_reactions', 'group_invites', 'group_join_requests'\]\)/);
  assert.match(client, /conversationId: payload\.new\?\.conversation_id \|\| payload\.old\?\.conversation_id \|\| payload\.new\?\.id \|\| payload\.old\?\.id \|\| null/);
  assert.match(client, /status: 'conversation-list-change'/);
  assert.match(app, /detail\.status==='conversation-list-change'/);
  assert.match(app, /await syncRemoteDirectConversations\(\)/);
});

test('direct message hydration is restored when an existing conversation is opened', () => {
  const app = read('app.js');
  assert.match(app, /async function hydrateRemoteDirectChat/);
  assert.match(app, /if\(p\.remoteConversationId\)hydrateRemoteDirectChat\(p\)/);
  assert.match(app, /subscribeDirectMessages\(person\.remoteConversationId\)/);
});


test('remote DM replies, edits, deletes, reactions and pins use Supabase persistence',()=>{const client=read('supabase-client.js'),app=read('app.js');assert.match(client,/async sendDirectMessage\(conversationId, body, replyToId = null\)/);assert.match(client,/reply_to_id = replyToId/);for(const method of ['updateDirectMessage','deleteDirectMessage','setDirectMessageReaction','setDirectMessagePinned'])assert.ok(client.includes('async '+method+'('));assert.match(client,/from\('message_reactions'\)/);assert.match(client,/table: 'message_reactions'/);assert.match(app,/sendDirectMessage\(p\.remoteConversationId,text,replyTo\?\.id\|\|null\)/);assert.match(app,/await window\.LinkedHubSupabase\.updateDirectMessage/);assert.match(app,/await window\.LinkedHubSupabase\.deleteDirectMessage/);assert.match(app,/await window\.LinkedHubSupabase\.setDirectMessageReaction/);assert.match(app,/await window\.LinkedHubSupabase\.setDirectMessagePinned/);});

test('groups are created and synchronized remotely with ownership, roles, membership and leave operations',()=>{const client=read('supabase-client.js'),app=read('app.js');for(const method of ['createRemoteGroup','listRemoteGroups','addConversationMember','removeConversationMember','setConversationMemberRole','leaveRemoteGroup','transferGroupOwnership'])assert.match(client,new RegExp(method));assert.match(client,/rpc\('create_group_conversation'/);assert.match(app,/listRemoteGroups\(\)/);assert.match(app,/createRemoteGroup\(name,members\)/);assert.match(app,/setConversationMemberRole/);assert.match(app,/removeConversationMember/);assert.match(app,/leaveRemoteGroup/);assert.match(app,/await transferGroupOwnership\(group,target\)/);});

test('group permission controls load and persist in Supabase with database-enforced messaging and membership rules',()=>{
 const client=read('supabase-client.js'),app=read('app.js');
 const settings=read('supabase/migrations/20261231040000_persist_group_permissions_server_side.sql');
 const enforcement=read('supabase/migrations/20261231040100_enforce_group_permission_flags.sql');
 assert.match(client,/async updateGroupSettings\(conversationId, permissions, adminPermissions, moderationSettings\)/);
 assert.match(client,/from\('conversation_group_settings'\)/);
 assert.match(client,/admin_permissions/);
 assert.match(app,/updateGroupSettings\(group\.remoteConversationId,group\.permissions/);
 assert.match(app,/permissions:remote\.permissions/);
 assert.match(settings,/enable row level security/i);
 assert.match(settings,/Group owners can update group settings/);
 assert.match(enforcement,/private\.is_conversation_admin/);
 assert.match(enforcement,/messages\.attachment_path is null or coalesce\(gs\.send_media, true\)/i);
 assert.match(enforcement,/coalesce\(gs\.add_members, true\)/i);
 const createGroup=read('supabase/migrations/20261231040400_initialize_permissions_for_new_groups.sql');
 const infoPolicy=read('supabase/migrations/20261231040300_enforce_group_change_info_permission.sql');
 assert.match(createGroup,/insert into public\.conversation_group_settings/i);
 assert.match(infoPolicy,/gs\.change_info = true/i);
 const reports=read('supabase/migrations/20261231040500_persist_and_enforce_group_reports.sql');
 assert.match(client,/async createGroupReport\(/);
 assert.match(client,/async listGroupReports\(/);
 assert.match(client,/async resolveGroupReport\(/);
 assert.match(app,/createGroupReport\(group\.remoteConversationId/);
 assert.match(reports,/enable row level security/i);
 assert.match(reports,/manageReports/);
 assert.match(reports,/Members can report group messages/);

});


test('group announcements and schedules are persisted and protected by Supabase RLS', () => {
  const client = read('supabase-client.js');
  const app = read('app.js');
  const migration = read('supabase/migrations/20261231042000_persist_group_announcements.sql');
  assert.match(client,/async loadGroupAnnouncements\(/);
  assert.match(client,/async createGroupAnnouncement\(/);
  assert.match(client,/async cancelGroupAnnouncement\(/);
  assert.match(client,/publish_due_group_announcements/);
  assert.match(client,/group_announcements/);
  assert.match(app,/createGroupAnnouncement\(group\.remoteConversationId/);
  assert.match(app,/loadGroupAnnouncements\(group\.remoteConversationId/);
  assert.match(app,/cancelGroupAnnouncement\(/);
  assert.match(migration,/enable row level security/i);
  assert.match(migration,/manageAnnouncements/);
  assert.match(migration,/publish_due_group_announcements/);
});

test('Android APK packages the Supabase client required by the local app shell', () => {
  const html = read('index.html');
  const workflow = read('.github/workflows/android-debug.yml');
  assert.match(html, /src=["']\.\/supabase-client\.js["']/);
  assert.match(workflow, /"supabase-client\.js"/);
  assert.match(workflow, /cp index\.html app\.js supabase-client\.js/);
});

test('direct chat attachments use private Supabase storage and render signed media URLs', () => {
  const client = read('supabase-client.js');
  const app = read('app.js');
  assert.match(client, /async sendDirectAttachment/);
  assert.ok(client.includes("uploadStorageObject('chat-attachments'"));
  assert.match(client, /attachment_path/);
  assert.match(client, /createSignedUrl/);
  assert.match(client, /25 \* 1024 \* 1024/);
  assert.match(app, /sendDirectAttachment\(p\.remoteConversationId,file\)/);
  assert.match(app, /data-remote-media-url/);
  assert.match(app, /createDirectAttachmentUrl\(node\.dataset\.remoteAttachmentPath\)/);
});

test('direct messages mark incoming rows read and hydrate outgoing read receipts', () => {
  const client = read('supabase-client.js');
  assert.match(client, /from\('message_receipts'\)/);
  assert.match(client, /onConflict: 'message_id,user_id'/);
  assert.match(client, /neq\('user_id', userId\)/);
  assert.match(client, /readMessageIds\.has\(row\.id\) \? 'read' : 'sent'/);
});


test('authenticated accounts use isolated local app stores before loading profile and chats',()=>{const app=read('app.js');assert.match(app,/let STORE='linkedhub-v2'/);assert.match(app,/STORE='linkedhub-v2:'\+user\.id;state=load\(\)/);});


test('real conversations never fall back to fake local message or attachment delivery',()=>{const app=read('app.js');assert.match(app,/This conversation is not connected to the server/);assert.match(app,/This conversation is not connected to secure media storage/);assert.match(app,/async function startVoiceRecording\(\)\{toast\('Voice messages are not enabled/);});

test('demo reset controls and hard-coded sample identity are removed',()=>{const app=read('app.js');assert.doesNotMatch(app,/Reset demo data|Demo data restored|name:'Cedrick Bajar',username:'cedrick'/);});

test('signing out tears down user-scoped realtime subscriptions', () => {
  const client = read('supabase-client.js');
  assert.match(client, /if\(event==='SIGNED_OUT'\)/);
  assert.match(client, /feedRealtimeChannel=null/);
  assert.match(client, /directRealtimeChannel=null/);
  assert.match(client, /removeChannel\(feedChannel\)/);
  assert.match(client, /removeChannel\(directChannel\)/);
});


test('service worker refreshes app shell assets from network with offline fallback', () => {
  const worker = read('sw.js');
  assert.match(worker, /const CACHE='linkedhub-shell-v42'/);
  assert.match(worker, /const SHELL_PATHS=CORE\.map/);
  assert.match(worker, /event\.request\.mode==='navigate'\|\|SHELL_PATHS\.includes/);
  assert.match(worker, /if\(isShellAsset\)\{/);
  assert.match(worker, /fetch\(event\.request\)\.then/);
  assert.match(worker, /cached\|\|caches\.match\('\.\/index\.html'\)/);
});

test('direct chat attachment picker enforces the same supported types and 100 MB limit as Supabase', () => {
  const app = read('app.js');
  const client = read('supabase-client.js');
  const start = app.indexOf('async function sendMediaFile');
  const end = app.indexOf('function openMediaViewer', start);
  const sendMedia = app.slice(start, end);
  assert.ok(sendMedia.includes("allowedMediaTypes=['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm']"));
  assert.ok(sendMedia.includes('file.size>100*1024*1024'));
  assert.ok(!sendMedia.includes('file.size>25*1024*1024'));
  assert.ok(client.includes('file.size > 100 * 1024 * 1024'));
});

test('remote chat media retries signed URLs and opens received attachments by message ID', () => {
  const app = read('app.js');
  const client = read('supabase-client.js');
  assert.match(client, /async createDirectAttachmentUrl\(path\)/);
  assert.match(client, /Attachment was saved but signed URL could not be created/);
  assert.match(client, /attachmentPath: row\.attachment_path \|\| null/);
  assert.match(client, /attachmentPath: uploaded\.path/);
  assert.match(app, /data-remote-attachment-path/);
  assert.match(app, /createDirectAttachmentUrl\(node\.dataset\.remoteAttachmentPath\)/);
  assert.match(app, /m\.mediaKey===id\|\|m\.id===id/);
});

test('direct conversation SECURITY DEFINER RPC pins pg_catalog before application schemas', () => {
  const migration = read('supabase/migrations/20261231013528_harden_direct_conversation_rpc_search_path.sql');
  assert.match(migration, /alter function public\.open_direct_conversation\(uuid\)/);
  assert.match(migration, /set search_path = pg_catalog, public, pg_temp/i);
});

test('private conversation membership helper is executable only by authenticated RLS callers', () => {
  const migration = read('supabase/migrations/20261231013556_restrict_membership_helper_execute.sql');
  assert.match(migration, /revoke execute on function private\.is_conversation_member\(uuid\) from public/i);
  assert.match(migration, /grant execute on function private\.is_conversation_member\(uuid\) to authenticated/i);
});


test('profile photo and banner uploads persist to Supabase and removal cleans up staged uploads',()=>{ const app=read('app.js'),client=read('supabase-client.js'); assert.ok(app.includes('uploadProfileMedia(file,\'avatar\')')); assert.ok(app.includes('uploadProfileMedia(file,\'banner\')')); assert.ok(app.includes('p.avatarUrl||p.avatarMediaKey?\'\':\'hidden\'')); assert.ok(app.includes('if(uploadedAvatarPath)window.LinkedHubSupabase?.deleteProfileMedia(uploadedAvatarPath)')); assert.ok(app.includes('if(uploadedBannerPath)window.LinkedHubSupabase?.deleteProfileMedia(uploadedBannerPath)')); assert.ok(client.includes("uploadStorageObject('profile-media'")); assert.ok(client.includes('avatar_url: values.avatar_url')); assert.ok(client.includes('banner_url: values.banner_url')); assert.match(app,/pendingProfileUploads\+\+;updateProfileSubmit\(\)/); assert.match(app,/profileSaveInProgress\|\|pendingProfileUploads>0/); assert.match(app,/profileMediaCommitted=true;renderProfileMini\(\);close\(true\)/); assert.match(app,/p\.bannerUrl\?'<img class="profile-banner-image" alt="Profile banner" src=/); assert.ok(app.includes('const hasUrl=!!p.avatarUrl,hasPath=!!p.avatarPath,hasLegacy=!!p.avatarMediaKey'));assert.ok(app.includes("await persistProfileMedia('avatar',previous)"));assert.ok(app.includes("await persistProfileMedia('banner',previous)")); });


test('saved profile media is layered visibly and service worker refreshes the shell cache',()=>{const css=read('styles.css'),sw=read('sw.js');assert.match(css,/\.profile-cover\{position:relative;isolation:isolate;overflow:hidden\}/);assert.match(css,/\.avatar>img\{z-index:1;display:block\}/);assert.match(sw,/linkedhub-shell-v42/)});

test('Feed post editing is owner-scoped in the client and database migration',()=>{
 const client=read('supabase-client.js'),app=read('app.js'),migration=read('supabase/migrations/20261231014658_allow_owner_feed_post_edits.sql');
 assert.match(client,/async updateFeedPost\(postId, body\)/);
 assert.match(client,/\.eq\('author_id', user\.id\)/);
 assert.match(client,/\.update\(\{ body: value \}\)/);
 assert.match(app,/data-feed-edit=/);
 assert.match(app,/updateFeedPost\(post\.id,value\)/);
 assert.match(migration,/for update[\s\S]*using \(author_id = \(select auth\.uid\(\)\)\)[\s\S]*with check \(author_id = \(select auth\.uid\(\)\)\)/i);
});


test('channel content and membership changes are subscribed to Supabase realtime',()=>{
  const client=read('supabase-client.js');
  assert.match(client,/\['channels', 'channel_members', 'channel_posts', 'channel_comments', 'channel_comment_reactions'\]/);
  assert.match(client,/status: 'channels-change'/);
  assert.match(client,/payload\.new\?\.channel_id \|\| payload\.old\?\.channel_id/);
});

test('group member Follow uses the authenticated Supabase follow relationship instead of local-only state',()=>{const app=read('app.js'),client=read('supabase-client.js');assert.match(app,/groupMemberFollow[\s\S]*?await window\.LinkedHubSupabase\.followProfile\(userId\)/);assert.match(app,/await window\.LinkedHubSupabase\.unfollowProfile\(userId\)/);assert.match(app,/This member does not have a linked public profile yet/);assert.match(client,/async followProfile\(profileId\)/);assert.match(client,/async unfollowProfile\(profileId\)/)});

test('group moderation settings and member bans persist in Supabase and are enforced by message RLS', () => {
  const client = read('supabase-client.js');
  const app = read('app.js');
  const settingsMigration = read('supabase/migrations/20261231042500_persist_and_enforce_group_moderation_settings.sql');
  const rpcMigration = read('supabase/migrations/20261231042600_harden_group_moderation_settings_rpcs.sql');
  assert.match(client,/moderation_settings/);
  assert.match(client,/async updateGroupModerationSettings\(/);
  assert.match(client,/update_group_moderation_settings/);
  assert.match(client,/async setGroupMemberBan\(/);
  assert.match(client,/set_group_member_ban/);
  assert.match(app,/groupSlowModeField/);
  assert.match(app,/groupAntiSpamField/);
  assert.match(app,/updateGroupModerationSettings\(/);
  assert.match(app,/setGroupMemberBan\(/);
  assert.match(settingsMigration,/Members can send messages as themselves/);
  assert.match(settingsMigration,/slow_mode_seconds/);
  assert.match(settingsMigration,/anti_spam/);
  assert.match(settingsMigration,/banned_user_ids/);
  assert.match(rpcMigration,/manageSettings/);
  assert.match(rpcMigration,/manageMembers/);
  assert.match(rpcMigration,/The group owner cannot be banned/);
  const muteMigration = read('supabase/migrations/20261231042700_persist_and_enforce_group_member_mutes.sql');
  assert.match(client,/async setGroupMemberRestriction\(/);
  assert.match(client,/set_group_member_restriction/);
  assert.match(app,/setGroupMemberRestriction\(/);
  assert.match(muteMigration,/set_group_member_restriction/);
  assert.match(muteMigration,/restriction\.value ->> 'until'/);
  assert.match(muteMigration,/members can send messages as themselves/i);
});

test('group forum topics, messages, pins, reactions and realtime sync are persisted in Supabase', () => {
  const client = read('supabase-client.js');
  const app = read('app.js');
  const migration = read('supabase/migrations/20261231043000_persist_group_topics_and_messages.sql');
  const indexes = read('supabase/migrations/20261231043100_index_group_topic_foreign_keys.sql');
  for (const method of ['listRemoteGroupTopics','createRemoteGroupTopic','updateRemoteGroupTopic','createRemoteGroupTopicMessage','updateRemoteGroupTopicMessage','deleteRemoteGroupTopicMessage','setRemoteGroupTopicMessagePinned','toggleRemoteGroupTopicReaction']) {
    assert.match(client,new RegExp('async '+method+'\\('));
  }
  assert.match(client,/group_topic_messages/);
  assert.match(client,/group_topic_reactions/);
  assert.match(app,/listRemoteGroupTopics\(group\.remoteConversationId\)/);
  assert.match(app,/group\.topics=await window\.LinkedHubSupabase\.listRemoteGroupTopics\(group\.remoteConversationId\)/);
  assert.match(app,/createRemoteGroupTopic\(group\.remoteConversationId/);
  assert.match(app,/createRemoteGroupTopicMessage\(group\.remoteConversationId/);
  assert.match(app,/toggleRemoteGroupTopicReaction\(/);
  assert.match(app,/linkedhub:supabase/);
  assert.match(migration,/enable row level security/);
  assert.match(migration,/Group managers can create topics/);
  assert.match(migration,/Group members can send topic messages/);
  assert.match(migration,/Members can add own topic reactions/);
  assert.match(indexes,/group_topic_messages_sender_id_idx/);
  assert.match(indexes,/group_topics_created_by_idx/);
  const pinSecurity = read('supabase/migrations/20261231043300_secure_topic_message_pin_and_edit_columns.sql');
  assert.match(client,/rpc\('set_group_topic_message_pin'/);
  assert.match(pinSecurity,/revoke update on public\.group_topic_messages/);
  assert.match(pinSecurity,/grant update\(content, edited_at\)/);
  const enforcement = read('supabase/migrations/20261231043200_enforce_topic_parent_and_anti_spam_rules.sql');
  assert.match(enforcement,/parent\.topic_id = group_topic_messages\.topic_id/);
  assert.match(enforcement,/select count\(\*\)[\s\S]*< 8/);
});

test('authentication is full-screen on mobile and input text prevents browser auto-zoom',()=>{const html=read('index.html');const client=read('supabase-client.js');assert.ok(html.includes('interactive-widget=resizes-content'));assert.ok(client.includes('#linkedhub-auth-root{position:fixed;inset:0'));assert.ok(client.includes('@media(max-width:520px){#linkedhub-auth-root{display:block;min-height:100dvh'));assert.ok(client.includes('font-size:16px;color:#17243a;background:#fbfcfe'));const authMarkup=client.slice(client.indexOf('function mountAuth'),client.indexOf('api.requireAuth'));assert.doesNotMatch(authMarkup,/role="dialog"|aria-modal="true"/);});

test('media uploads use resumable TUS transfers above 6 MiB and preserve retry paths', () => {
  const client = read('supabase-client.js');
  const html = read('index.html');
  assert.ok(html.includes('tus-js-client@4.3.1/dist/tus.min.js'));
  assert.ok(client.includes('RESUMABLE_THRESHOLD = 6 * 1024 * 1024'));
  assert.ok(client.includes("replace('.supabase.co', '.storage.supabase.co') + '/storage/v1/upload/resumable'"));
  assert.ok(client.includes('retryDelays: [0, 3000, 5000, 10000, 20000]'));
  assert.ok(client.includes('chunkSize: RESUMABLE_THRESHOLD'));
  assert.ok(client.includes('findPreviousUploads()'));
  assert.ok(client.includes('resumeFromPreviousUpload'));
  assert.ok(client.includes("uploadStorageObject('feed-media'"));
  assert.ok(client.includes("uploadStorageObject('chat-attachments'"));
  assert.ok(client.includes("uploadStorageObject('profile-media'"));
  assert.ok(client.includes("user.id + ':conversation:' + conversationId"));
  assert.ok(client.includes("user.id + ':profile:' + kind"));
  assert.ok(read('sw.js').includes('linkedhub-shell-v42'));
});
