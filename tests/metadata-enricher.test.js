'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const enricher = require('../src/content/metadata-enricher.js');
const categories = require('../src/shared/categories.js');
const parsers = require('../src/shared/parsers.js');
const defaults = require('../src/shared/defaults.js');
const engine = require('../src/shared/filter-engine.js');

test('extractVideoId extracts 11-char IDs from watch and shorts URLs', () => {
  assert.equal(enricher.extractVideoId('/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(enricher.extractVideoId('/watch?v=abc_123-XYZ&t=42s'), 'abc_123-XYZ');
  assert.equal(enricher.extractVideoId('/shorts/9876543210A'), '9876543210A');
  assert.equal(enricher.extractVideoId('/playlist?list=PL12345'), null);
});

test('parsePlayerResponse accurately detects live replays, official categories, views, and podcast descriptions', () => {
  // Real-world BINK #3 case: 5-year-old live stream replay + podcast links in description
  const binkPlayerResponse = {
    videoDetails: {
      videoId: 'bink0000003',
      lengthSeconds: '4935',
      viewCount: '47806',
      isLiveContent: true,
      keywords: ['BU İLİŞKİ NASIL KURTULUR?', 'Mert Günhan'],
      shortDescription: 'Spotify: https://open.spotify.com/show/xyz\nApple Podcasts: https://podcasts.apple.com/tr/podcast/bink'
    },
    microformat: {
      playerMicroformatRenderer: {
        category: 'Entertainment',
        publishDate: '2020-12-27'
      }
    }
  };

  const deep = enricher.parsePlayerResponse(binkPlayerResponse);
  assert.equal(deep.ytCategory, 'Entertainment');
  assert.equal(deep.isLiveReplay, true);
  assert.equal(deep.isLiveNow, false);
  assert.equal(deep.lengthSeconds, 4935);
  assert.equal(deep.viewCount, 47806);

  const cardMeta = {
    isShelf: false,
    videoId: 'bink0000003',
    title: 'BINK #3 - ÇÜRÜK DİŞLER',
    channelName: 'Mert Günhan ve Yiğitcan Erdoğan',
    durationSec: 4935,
    views: 47000,
    ageDays: 1825,
    isShorts: false,
    isLive: false,
    isLiveReplay: false,
    isUpcoming: false,
    isMix: false,
    isWatched: false,
    watchedPercent: 0,
    isMembersOnly: false,
    fingerprint: 'initial'
  };

  const merged = enricher.mergeDeepIntoMeta(cardMeta, deep, categories, parsers.textIncludes);
  assert.equal(merged.isLiveReplay, true);
  assert.ok(merged.detectedCategories.includes('podcast'));
  assert.ok(merged.detectedCategories.includes('entertainment'));

  // Profile with Podcast Blacklist must now block BINK #3
  const podcastBlProfile = defaults.createProfile({
    categories: { mode: 'blacklist', selected: ['podcast'] }
  });
  const res1 = engine.evaluateVideo(merged, podcastBlProfile, { enabled: true, surface: 'home' });
  assert.equal(res1.action, 'hide');
  assert.equal(res1.category, 'category');

  // Profile with Live Replay Blacklist must also block BINK #3
  const replayBlProfile = defaults.createProfile({
    contentTypes: { mode: 'blacklist', hideShorts: false, hideLiveReplays: true }
  });
  const res2 = engine.evaluateVideo(merged, replayBlProfile, { enabled: true, surface: 'home' });
  assert.equal(res2.action, 'hide');
  assert.equal(res2.category, 'contentType');
});

test('extractPlayerResponseFromHtml handles trailing JS in the same script tag', () => {
  const html = `<html><head><script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"game1234567","lengthSeconds":"17389","viewCount":"4500","isLiveContent":false,"shortDescription":"test {braces} \\"quoted\\""},"microformat":{"playerMicroformatRenderer":{"category":"Gaming","publishDate":"2026-12-26"}}};var meta = document.createElement('meta');</script></head></html>`;

  const deep = enricher.extractPlayerResponseFromHtml(html);
  assert.ok(deep);
  assert.equal(deep.videoId, 'game1234567');
  assert.equal(deep.ytCategory, 'Gaming');
  assert.equal(deep.isLiveReplay, false);
  assert.equal(deep.lengthSeconds, 17389);

  // Official Gaming category catches videos whose title doesn't contain "oyun"
  const merged = enricher.mergeDeepIntoMeta(
    {
      title: '5 Saat Boyunca Tüm Okyanusu Yüzmeye Çalıştım!',
      channelName: 'Samed Güngör Replay',
      durationSec: 17389,
      views: null,
      ageDays: 1,
      fingerprint: 'init'
    },
    deep,
    categories,
    parsers.textIncludes
  );
  assert.ok(merged.detectedCategories.includes('gaming'));
  assert.equal(merged.views, 4500);
});

test('parseCompactViewCount handles standalone TR/EN compact view tokens and rejects dates/durations', () => {
  assert.equal(parsers.parseCompactViewCount('47 B', true), 47000);
  assert.equal(parsers.parseCompactViewCount('4,5 B', true), 4500);
  assert.equal(parsers.parseCompactViewCount('1,3 Mn', true), 1300000);
  assert.equal(parsers.parseCompactViewCount('115', true), 115);
  assert.equal(parsers.parseCompactViewCount('▷ 69 B', true), 69000);
  assert.equal(parsers.parseCompactViewCount('1.2M', false), 1200000);
  assert.equal(parsers.parseCompactViewCount('450K', false), 450000);

  // Must NOT parse dates or durations as views
  assert.equal(parsers.parseCompactViewCount('5 yıl önce', true), null);
  assert.equal(parsers.parseCompactViewCount('12 dk. önce', true), null);
  assert.equal(parsers.parseCompactViewCount('1:22:15', true), null);
});
