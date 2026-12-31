const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'supabase-client.js'), 'utf8');

test('first authentication screen stays inside the existing Supabase client', () => {
  assert.match(source, /function mountAuth\(callback\)/);
  assert.match(source, /Welcome back/);
  assert.match(source, /Forgot password\?/);
  assert.match(source, /Create account/);
  assert.match(source, /api\.signInWithPassword\(email,password\)/);
  assert.equal((source.match(/createClient\(/g) || []).length, 1);
});

test('signup stores password through Supabase Auth, never in user metadata', () => {
  assert.match(source, /signUpWithPassword\(email, password, metadata = \{\}\)/);
  assert.match(source, /client\.auth\.signUp\(\{ email: String\(email \|\| ''\)\.trim\(\)\.toLowerCase\(\), password: String\(password \|\| ''\), options: \{ data: metadata \} \}\)/);
  assert.match(source, /api\.signUpWithPassword\(email,password,\{full_name,username:username\.toLowerCase\(\)\}\)/);
  assert.doesNotMatch(source, /sendEmailOtp\(email,\{full_name,username,password\}/);
});

test('signup and password recovery verify the correct six-digit OTP type', () => {
  assert.match(source, /verifyEmailOtp\(email, token, type = 'signup'\)/);
  assert.match(source, /mode==='verify-recovery'\?'recovery':'signup'/);
  assert.match(source, /resetAccountPassword\(email\)/);
  assert.match(source, /client\.auth\.updateUser\(\{password\}\)/);
  assert.match(source, /pattern=\"\[0-9\]\{6\}\"/);
});


test('profile creation checks username ownership and gives a clear conflict message', () => {
  assert.match(source, /requestedUsername = String\(values\.username \|\| current\?\.username \|\| meta\.username \|\| ''\)\.trim\(\)\.toLowerCase\(\)/);
  assert.match(source, /That username is already taken\. Please choose another username\./);
  assert.match(source, /\.eq\('username',username\.toLowerCase\(\)\)\.maybeSingle\(\)/);
  assert.match(source, /error\.code === '23505'/);
});
