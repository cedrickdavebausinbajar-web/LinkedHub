const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('authentication client is loaded before the app and uses a pinned SDK', () => {
  const html = read('index.html');
  assert.match(html, /@supabase\/supabase-js@2\.121\.0/);
  assert.ok(html.indexOf('./auth.js') < html.indexOf('./app.js'));
  assert.match(html, /\.\/auth\.css/);
});

test('account creation and login use email/password with the profile name', () => {
  const auth = read('auth.js');
  assert.match(auth, /signInWithPassword\(\{email,password/);
  assert.match(auth, /auth\.signUp\(\{email,password/);
  assert.match(auth, /data:\{full_name:fullName\}/);
  assert.match(auth, /verifyOtp\(\{email,token,type\}\)/);
});

test('signup and recovery verification are numeric email OTP flows, not URL redirects', () => {
  const auth = read('auth.js');
  assert.match(auth, /type=mode==='verify-recovery'\?'recovery':'signup'/);
  assert.match(auth, /resetPasswordForEmail\(email\)/);
  assert.match(auth, /updateUser\(\{password\}\)/);
  assert.match(auth, /detectSessionInUrl:false/);
  assert.match(auth, /linkedhub-v2-user-/);
  assert.match(auth, /authUserId:user.id/);
  assert.match(auth, /window.location.reload\\(\\)/);
  assert.match(auth, /inputmode="numeric"/);
  assert.doesNotMatch(auth, /phone:|emailRedirectTo|ConfirmationURL/);
});

test('Android package and offline shell include the authentication assets', () => {
  const workflow = read('.github/workflows/android-debug.yml');
  const serviceWorker = read('sw.js');
  assert.match(workflow, /cp index\.html app\.js auth\.js auth\.css styles\.css/);
  assert.match(serviceWorker, /\.\/auth\.js/);
  assert.match(serviceWorker, /\.\/auth\.css/);
});
