'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const defaults = require('../src/shared/defaults.js');
const engine = require('../src/shared/filter-engine.js');
const categories = require('../src/shared/categories.js');
const parsers = require('../src/shared/parsers.js');

const baseVideo = {
  title: 'Modern JavaScript Dersleri',
  channelName: 'Kod Akademi',
  durationSec: 600,
  views: 25000,
  ageDays: 10,
  isShorts: false,
  isLive: false,
  isLiveReplay: false,
  isUpcoming: false,
  isMix: false,
  isWatched: false,
  watchedPercent: 0,
  isMembersOnly: false
};

test('respects global enabled toggle and surface settings', () => {
  const profile = defaults.createProfile({
    surfaces: { home: true, watch: false },
    contentTypes: { hideShorts: true }
  });
  const shortsVideo = { ...baseVideo, isShorts: true };

  assert.equal(engine.evaluateVideo(shortsVideo, profile, { enabled: false, surface: 'home' }).action, 'allow');
  assert.equal(engine.evaluateVideo(shortsVideo, profile, { enabled: true, surface: 'watch' }).action, 'allow');
  assert.equal(engine.evaluateVideo(shortsVideo, profile, { enabled: true, surface: 'other' }).action, 'allow');
  assert.equal(engine.evaluateVideo(shortsVideo, profile, { enabled: true, surface: 'home' }).action, 'hide');
});

test('supports hide and blur display modes with clear reasons', () => {
  const blurProfile = defaults.createProfile({
    displayMode: 'blur',
    contentTypes: { hideShorts: true }
  });
  const res = engine.evaluateVideo({ ...baseVideo, isShorts: true }, blurProfile, { enabled: true, surface: 'home' });
  assert.equal(res.matched, true);
  assert.equal(res.action, 'blur');
  assert.equal(res.category, 'contentType');
  assert.ok(res.reason.includes('Shorts'));
});

test('keyword and regex blacklist matching + invalid regex safety', () => {
  const profile = defaults.createProfile({
    keywords: {
      blacklist: [
        defaults.createKeywordRule('magazin', false, true),
        defaults.createKeywordRule('^\\[REKLAM\\]', true, true),
        defaults.createKeywordRule('([unclosed', true, true),
        defaults.createKeywordRule('devredışı', false, false)
      ],
      whitelist: []
    }
  });

  const r1 = engine.evaluateVideo({ ...baseVideo, title: 'Son Dakika MAGAZİN Haberleri' }, profile, { enabled: true, surface: 'home' });
  assert.equal(r1.action, 'hide');
  assert.equal(r1.category, 'keyword');

  const r2 = engine.evaluateVideo({ ...baseVideo, title: '[REKLAM] Yeni Ürün' }, profile, { enabled: true, surface: 'home' });
  assert.equal(r2.action, 'hide');
  assert.equal(r2.category, 'keyword');

  const r3 = engine.evaluateVideo({ ...baseVideo, title: 'devredışı kural testi' }, profile, { enabled: true, surface: 'home' });
  assert.equal(r3.action, 'allow');

  assert.equal(engine.validateRegex('^[a-z]+$').valid, true);
  assert.equal(engine.validateRegex('([invalid').valid, false);
});

test('whitelist override and strict modes work properly', () => {
  const overrideProfile = defaults.createProfile({
    keywords: {
      blacklist: [defaults.createKeywordRule('oyun', false, true)],
      whitelist: [defaults.createKeywordRule('satranç', false, true)],
      whitelistMode: 'override'
    },
    metrics: { durationMode: 'whitelist', maxDurationSec: 300 }
  });

  assert.equal(
    engine.evaluateVideo({ ...baseVideo, title: 'Satranç Oyun Analizi', durationSec: 1800 }, overrideProfile, { enabled: true, surface: 'home' }).action,
    'allow'
  );
  assert.equal(
    engine.evaluateVideo({ ...baseVideo, title: 'Rastgele Oyun Videosu', durationSec: 1800 }, overrideProfile, { enabled: true, surface: 'home' }).action,
    'hide'
  );

  const strictProfile = defaults.createProfile({
    keywords: {
      blacklist: [],
      whitelist: [defaults.createKeywordRule('javascript|typescript', true, true)],
      whitelistMode: 'strict'
    }
  });

  assert.equal(
    engine.evaluateVideo({ ...baseVideo, title: 'TypeScript Generics Rehberi' }, strictProfile, { enabled: true, surface: 'home' }).action,
    'allow'
  );
  assert.equal(
    engine.evaluateVideo({ ...baseVideo, title: 'Kedi Videoları Derlemesi' }, strictProfile, { enabled: true, surface: 'home' }).category,
    'whitelist'
  );
});

test('category detection and category Blacklist / Whitelist modes work accurately', () => {
  const gamingVideo = { ...baseVideo, title: 'Elden Ring Boss Rehberi', channelName: 'SworD GaminG' };
  const techVideo = { ...baseVideo, title: 'Rust ile Sistem Programlama', channelName: 'Yazılım TV' };

  const detectedGaming = categories.detectCategories(gamingVideo, parsers.textIncludes);
  assert.ok(detectedGaming.includes('gaming'));

  // Category Blacklist
  const blProfile = defaults.createProfile({
    categories: { mode: 'blacklist', selected: ['gaming'] }
  });
  assert.equal(engine.evaluateVideo(gamingVideo, blProfile, { enabled: true, surface: 'home' }).category, 'category');
  assert.equal(engine.evaluateVideo(techVideo, blProfile, { enabled: true, surface: 'home' }).action, 'allow');

  // Category Whitelist (only allow Tech)
  const wlProfile = defaults.createProfile({
    categories: { mode: 'whitelist', selected: ['tech'] }
  });
  assert.equal(engine.evaluateVideo(techVideo, wlProfile, { enabled: true, surface: 'home' }).action, 'allow');
  assert.equal(engine.evaluateVideo(gamingVideo, wlProfile, { enabled: true, surface: 'home' }).category, 'category');
});

test('duration, views, and age support BOTH Whitelist (allowed range) and Blacklist (blocked range)', () => {
  // Duration Blacklist: block 45+ min videos
  const blockOver45 = defaults.createProfile({
    metrics: { durationMode: 'blacklist', minDurationSec: 45 * 60, maxDurationSec: null }
  });
  assert.equal(engine.evaluateVideo({ ...baseVideo, durationSec: 50 * 60 }, blockOver45, { enabled: true, surface: 'home' }).category, 'duration');
  assert.equal(engine.evaluateVideo({ ...baseVideo, durationSec: 30 * 60 }, blockOver45, { enabled: true, surface: 'home' }).action, 'allow');

  // Duration Blacklist: block under 50 min videos
  const blockUnder50 = defaults.createProfile({
    metrics: { durationMode: 'blacklist', minDurationSec: null, maxDurationSec: 50 * 60 }
  });
  assert.equal(engine.evaluateVideo({ ...baseVideo, durationSec: 20 * 60 }, blockUnder50, { enabled: true, surface: 'home' }).category, 'duration');
  assert.equal(engine.evaluateVideo({ ...baseVideo, durationSec: 65 * 60 }, blockUnder50, { enabled: true, surface: 'home' }).action, 'allow');

  // Duration Whitelist: only allow 45+ min videos
  const onlyOver45 = defaults.createProfile({
    metrics: { durationMode: 'whitelist', minDurationSec: 45 * 60, maxDurationSec: null }
  });
  assert.equal(engine.evaluateVideo({ ...baseVideo, durationSec: 50 * 60 }, onlyOver45, { enabled: true, surface: 'home' }).action, 'allow');
  assert.equal(engine.evaluateVideo({ ...baseVideo, durationSec: 30 * 60 }, onlyOver45, { enabled: true, surface: 'home' }).category, 'duration');

  // Views Blacklist: block < 1000 views
  const blockLowViews = defaults.createProfile({
    metrics: { viewsMode: 'blacklist', minViews: null, maxViews: 1000 }
  });
  assert.equal(engine.evaluateVideo({ ...baseVideo, views: 500 }, blockLowViews, { enabled: true, surface: 'home' }).category, 'views');
  assert.equal(engine.evaluateVideo({ ...baseVideo, views: 5000 }, blockLowViews, { enabled: true, surface: 'home' }).action, 'allow');

  // Age Blacklist: block older than 365 days
  const blockOld = defaults.createProfile({
    metrics: { ageMode: 'blacklist', minAgeDays: 365, maxAgeDays: null }
  });
  assert.equal(engine.evaluateVideo({ ...baseVideo, ageDays: 500 }, blockOld, { enabled: true, surface: 'home' }).category, 'age');
  assert.equal(engine.evaluateVideo({ ...baseVideo, ageDays: 30 }, blockOld, { enabled: true, surface: 'home' }).action, 'allow');

  // Missing metadata must not falsely block
  assert.equal(
    engine.evaluateVideo({ ...baseVideo, durationSec: null, views: null, ageDays: null }, blockOver45, { enabled: true, surface: 'home' }).action,
    'allow'
  );
});

test('content types support live replays and BOTH Blacklist & Whitelist modes', () => {
  const blProfile = defaults.createProfile({
    contentTypes: {
      mode: 'blacklist',
      hideShorts: false,
      hideLive: true,
      hideLiveReplays: true,
      hideUpcoming: true,
      hideMix: true,
      hideMembersOnly: true,
      hideWatched: true,
      watchedMinPercent: 50
    }
  });

  assert.equal(engine.evaluateVideo({ ...baseVideo, isLiveReplay: true }, blProfile, { enabled: true, surface: 'home' }).action, 'hide');
  assert.equal(engine.evaluateVideo({ ...baseVideo, isWatched: true, watchedPercent: 30 }, blProfile, { enabled: true, surface: 'home' }).action, 'allow');
  assert.equal(engine.evaluateVideo({ ...baseVideo, isWatched: true, watchedPercent: 75 }, blProfile, { enabled: true, surface: 'home' }).action, 'hide');

  // Content Type Whitelist: ONLY show live streams & live replays
  const wlProfile = defaults.createProfile({
    contentTypes: {
      mode: 'whitelist',
      hideShorts: false,
      hideLive: true,
      hideLiveReplays: true,
      hideUpcoming: false,
      hideMix: false,
      hideMembersOnly: false,
      hideWatched: false
    }
  });

  assert.equal(engine.evaluateVideo({ ...baseVideo, isLive: true }, wlProfile, { enabled: true, surface: 'home' }).action, 'allow');
  assert.equal(engine.evaluateVideo({ ...baseVideo, isLiveReplay: true }, wlProfile, { enabled: true, surface: 'home' }).action, 'allow');
  assert.equal(engine.evaluateVideo(baseVideo, wlProfile, { enabled: true, surface: 'home' }).category, 'contentType');
});
