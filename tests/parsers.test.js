'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const parsers = require('../src/shared/parsers.js');

test('textIncludes handles Turkish and English case folding accurately', () => {
  assert.equal(parsers.textIncludes('İSTANBUL Gezi Rehberi', 'istanbul'), true);
  assert.equal(parsers.textIncludes('ISPARTA Gülleri', 'ısparta'), true);
  assert.equal(parsers.textIncludes('Işık Hızı Deneyi', 'ışık'), true);
  assert.equal(parsers.textIncludes('INTERSTELLAR Soundtrack', 'interstellar'), true);
  assert.equal(parsers.textIncludes('Şarkı Listesi', 'şarkı'), true);
  assert.equal(parsers.textIncludes('Şarkı Listesi', 'sarki'), false);
  assert.equal(parsers.textIncludes('', 'test'), false);
});

test('parseDuration parses MM:SS, H:MM:SS and ignores non-duration badges', () => {
  assert.equal(parsers.parseDuration('4:12'), 252);
  assert.equal(parsers.parseDuration('0:59'), 59);
  assert.equal(parsers.parseDuration('1:05:30'), 3930);
  assert.equal(parsers.parseDuration('12:00:00'), 43200);
  assert.equal(parsers.parseDuration('CANLI'), null);
  assert.equal(parsers.parseDuration('LIVE'), null);
  assert.equal(parsers.parseDuration('SHORTS'), null);
  assert.equal(parsers.parseDuration('1:99'), null);
  assert.equal(parsers.parseDuration(''), null);
});

test('parseDurationFromAria parses TR and EN aria labels', () => {
  assert.equal(parsers.parseDurationFromAria('1 hour, 2 minutes, 15 seconds'), 3735);
  assert.equal(parsers.parseDurationFromAria('12 minutes, 5 seconds'), 725);
  assert.equal(parsers.parseDurationFromAria('1 saat 10 dakika 20 saniye'), 4220);
  assert.equal(parsers.parseDurationFromAria('45 saniye'), 45);
  assert.equal(parsers.parseDurationFromAria('12 dk. 5 sn.'), 725);
  assert.equal(parsers.parseDurationFromAria('No duration here'), null);
});

test('parseViewCount parses TR, EN, and compact icon-prefixed formats accurately', () => {
  // Turkish
  assert.equal(parsers.parseViewCount('1,2 Mn görüntüleme'), 1200000);
  assert.equal(parsers.parseViewCount('450 B görüntüleme'), 450000);
  assert.equal(parsers.parseViewCount('1,5 Mr görüntüleme'), 1500000000);
  assert.equal(parsers.parseViewCount('12.345 görüntüleme'), 12345);
  assert.equal(parsers.parseViewCount('980 görüntüleme'), 980);
  assert.equal(parsers.parseViewCount('Görüntüleme yok'), 0);
  assert.equal(parsers.parseViewCount('1,2 B kişi izliyor'), 1200);

  // Compact play icon format (e.g. "▷ 115", "▷ 1,2 B")
  assert.equal(parsers.parseViewCount('▷ 115'), 115);
  assert.equal(parsers.parseViewCount('▷ 1,2 B'), 1200);

  // English
  assert.equal(parsers.parseViewCount('1.2M views'), 1200000);
  assert.equal(parsers.parseViewCount('450K views'), 450000);
  assert.equal(parsers.parseViewCount('1.5B views'), 1500000000);
  assert.equal(parsers.parseViewCount('12,345 views'), 12345);
  assert.equal(parsers.parseViewCount('No views'), 0);
  assert.equal(parsers.parseViewCount('2.4K watching'), 2400);

  // Non-view text
  assert.equal(parsers.parseViewCount('3 gün önce'), null);
  assert.equal(parsers.parseViewCount('12 dk. önce'), null);
});

test('parsePublishAgeDays parses full and abbreviated TR and EN relative dates', () => {
  assert.equal(parsers.parsePublishAgeDays('3 gün önce'), 3);
  assert.equal(parsers.parsePublishAgeDays('3 gün önce yayınlandı'), 3);
  assert.equal(parsers.parsePublishAgeDays('12 saat önce'), 0.5);
  assert.equal(parsers.parsePublishAgeDays('6 sa. önce'), 0.25);
  assert.ok(Math.abs(parsers.parsePublishAgeDays('12 dk. önce') - 12 / 1440) < 1e-9);
  assert.equal(parsers.parsePublishAgeDays('2 hafta önce'), 14);
  assert.equal(parsers.parsePublishAgeDays('2 hf. önce'), 14);
  assert.equal(parsers.parsePublishAgeDays('3 ay önce'), 90);
  assert.equal(parsers.parsePublishAgeDays('2 yıl önce'), 730);

  assert.equal(parsers.parsePublishAgeDays('5 days ago'), 5);
  assert.equal(parsers.parsePublishAgeDays('Streamed 1 week ago'), 7);
  assert.equal(parsers.parsePublishAgeDays('Premiered 6 hours ago'), 0.25);
  assert.equal(parsers.parsePublishAgeDays('1 year ago'), 365);

  assert.equal(parsers.parsePublishAgeDays('450 B görüntüleme'), null);
});

test('isLiveReplayText distinguishes live stream replays from regular uploads', () => {
  assert.equal(parsers.isLiveReplayText('3 gün önce yayınlandı'), true);
  assert.equal(parsers.isLiveReplayText('12 dk. önce yayınlandı'), true);
  assert.equal(parsers.isLiveReplayText('Streamed 2 days ago'), true);
  assert.equal(parsers.isLiveReplayText('Canlı Yayın Tekrarı - Bölüm 5'), true);

  assert.equal(parsers.isLiveReplayText('3 gün önce'), false);
  assert.equal(parsers.isLiveReplayText('2 days ago'), false);
  assert.equal(parsers.isLiveReplayText('Premiered 5 hours ago'), false);
});
