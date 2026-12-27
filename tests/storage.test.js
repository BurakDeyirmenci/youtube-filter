'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const defaults = require('../src/shared/defaults.js');
const storage = require('../src/shared/storage.js');

test('sanitizeState returns 8 built-in profiles and migrates v1 state safely', () => {
  const s1 = storage.sanitizeState(null);
  assert.equal(s1.enabled, true);
  assert.equal(s1.theme, 'system');
  assert.equal(s1.profiles.length, 8);
  assert.equal(s1.activeProfileId, 'default');

  // Simulate upgrading from schemaVersion 1 with user's custom profile
  const v1State = {
    schemaVersion: 1,
    enabled: true,
    activeProfileId: 'default',
    profiles: [
      { id: 'default', name: 'Varsayılan', keywords: { blacklist: [{ pattern: 'benimkelimem', isRegex: false }] } },
      { id: 'custom1', name: 'Özel Profilim' }
    ]
  };

  const migrated = storage.sanitizeState(v1State);
  assert.equal(migrated.schemaVersion, 2);
  assert.equal(migrated.profiles.length, 9); // 2 existing + 7 new built-in profiles
  assert.equal(migrated.profiles[0].keywords.blacklist[0].pattern, 'benimkelimem');
  assert.ok(migrated.profiles.some((p) => p.id === 'custom1'));
  assert.ok(migrated.profiles.some((p) => p.id === 'no_streams'));
});

test('exportConfig and validateAndImportConfig round-trip with theme and v2 fields', () => {
  const initial = defaults.createDefaultState();
  initial.theme = 'light';
  initial.profiles[0].keywords.blacklist.push(defaults.createKeywordRule('spoiler', false, true));
  initial.profiles[0].categories = { mode: 'whitelist', selected: ['tech', 'education'] };

  const exported = storage.exportConfig(initial);
  const parsed = JSON.parse(exported);
  assert.equal(parsed.app, 'youtube-kapsamli-filtre');
  assert.equal(parsed.theme, 'light');
  assert.equal(parsed.profiles.length, 8);

  const replaced = storage.validateAndImportConfig(exported, defaults.createDefaultState(), 'replace');
  assert.equal(replaced.ok, true);
  assert.equal(replaced.state.theme, 'light');
  assert.equal(replaced.state.profiles[0].keywords.blacklist[0].pattern, 'spoiler');
  assert.deepEqual(replaced.state.profiles[0].categories, { mode: 'whitelist', selected: ['tech', 'education'] });

  const merged = storage.validateAndImportConfig(exported, initial, 'merge');
  assert.equal(merged.ok, true);
  assert.equal(merged.state.profiles.length, 16);
  const ids = new Set(merged.state.profiles.map((p) => p.id));
  assert.equal(ids.size, 16);
});

test('validateAndImportConfig rejects malformed JSON and invalid schemas cleanly', () => {
  const base = defaults.createDefaultState();
  assert.equal(storage.validateAndImportConfig('{broken json', base, 'replace').ok, false);
  assert.equal(storage.validateAndImportConfig('[]', base, 'replace').ok, false);
  assert.equal(storage.validateAndImportConfig('{"profiles":[]}', base, 'replace').ok, false);
  assert.equal(storage.validateAndImportConfig('{"profiles":[{"name":""}]}', base, 'replace').ok, false);
});

test('loadState and saveState work with injected storage mock', async () => {
  const mem = {};
  const mockArea = {
    get(keys, cb) {
      const out = {};
      keys.forEach((k) => {
        if (k in mem) out[k] = mem[k];
      });
      cb(out);
    },
    set(obj, cb) {
      Object.assign(mem, obj);
      cb();
    }
  };

  const s = await storage.loadState(mockArea);
  assert.equal(s.profiles.length, 8);

  s.enabled = false;
  s.theme = 'light';
  await storage.saveState(s, mockArea);

  const reloaded = await storage.loadState(mockArea);
  assert.equal(reloaded.enabled, false);
  assert.equal(reloaded.theme, 'light');
});
