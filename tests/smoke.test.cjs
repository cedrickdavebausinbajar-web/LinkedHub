const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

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
