(function (root) {
  'use strict';

  const YTFilter = (root.YTFilter = root.YTFilter || {});

  const SCHEMA_VERSION = 2;
  const STORAGE_KEY = 'ytf_state_v1';

  function generateId(prefix) {
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix || 'id'}_${Date.now().toString(36)}_${rand}`;
  }

  function createKeywordRule(pattern, isRegex, enabled) {
    return {
      id: generateId('rule'),
      pattern: String(pattern || '').trim(),
      isRegex: Boolean(isRegex),
      enabled: enabled !== false
    };
  }

  function toNullableNonNegNumber(val) {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) return null;
    return num;
  }

  function clampPercent(val, fallback) {
    if (val === null || val === undefined || val === '') return fallback;
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(0, Math.min(100, Math.round(num)));
  }

  function normalizeFilterMode(val, fallback) {
    if (val === 'blacklist' || val === 'whitelist') return val;
    return fallback || 'blacklist';
  }

  function createProfile(overrides) {
    const o = overrides || {};
    const rawCt = o.contentTypes || {};
    const rawM = o.metrics || {};
    const rawCat = o.categories || {};

    return {
      id: o.id || generateId('profile'),
      name: typeof o.name === 'string' && o.name.trim() ? o.name.trim() : 'Yeni Profil',
      description: typeof o.description === 'string' ? o.description.trim() : '',
      surfaces: {
        home: o.surfaces && typeof o.surfaces.home === 'boolean' ? o.surfaces.home : true,
        watch: o.surfaces && typeof o.surfaces.watch === 'boolean' ? o.surfaces.watch : true
      },
      displayMode: o.displayMode === 'blur' ? 'blur' : 'hide',
      blurSettings: {
        showReason: o.blurSettings && typeof o.blurSettings.showReason === 'boolean' ? o.blurSettings.showReason : true,
        allowReveal: o.blurSettings && typeof o.blurSettings.allowReveal === 'boolean' ? o.blurSettings.allowReveal : true
      },
      keywords: {
        blacklist: Array.isArray(o.keywords && o.keywords.blacklist)
          ? o.keywords.blacklist.map((r) => ({
              id: r.id || generateId('rule'),
              pattern: String(r.pattern || '').trim(),
              isRegex: Boolean(r.isRegex),
              enabled: r.enabled !== false
            }))
          : [],
        whitelist: Array.isArray(o.keywords && o.keywords.whitelist)
          ? o.keywords.whitelist.map((r) => ({
              id: r.id || generateId('rule'),
              pattern: String(r.pattern || '').trim(),
              isRegex: Boolean(r.isRegex),
              enabled: r.enabled !== false
            }))
          : [],
        whitelistMode: o.keywords && o.keywords.whitelistMode === 'strict' ? 'strict' : 'override'
      },
      categories: {
        mode: normalizeFilterMode(rawCat.mode, 'blacklist'),
        selected: Array.isArray(rawCat.selected)
          ? Array.from(new Set(rawCat.selected.map((s) => String(s).trim()).filter(Boolean)))
          : []
      },
      metrics: {
        durationMode: normalizeFilterMode(rawM.durationMode, 'whitelist'),
        minDurationSec: toNullableNonNegNumber(rawM.minDurationSec),
        maxDurationSec: toNullableNonNegNumber(rawM.maxDurationSec),
        viewsMode: normalizeFilterMode(rawM.viewsMode, 'whitelist'),
        minViews: toNullableNonNegNumber(rawM.minViews),
        maxViews: toNullableNonNegNumber(rawM.maxViews),
        ageMode: normalizeFilterMode(rawM.ageMode, 'whitelist'),
        minAgeDays: toNullableNonNegNumber(rawM.minAgeDays),
        maxAgeDays: toNullableNonNegNumber(rawM.maxAgeDays)
      },
      contentTypes: {
        mode: normalizeFilterMode(rawCt.mode, 'blacklist'),
        hideShorts: typeof rawCt.hideShorts === 'boolean' ? rawCt.hideShorts : true,
        hideLive: typeof rawCt.hideLive === 'boolean' ? rawCt.hideLive : false,
        hideLiveReplays: typeof rawCt.hideLiveReplays === 'boolean' ? rawCt.hideLiveReplays : false,
        hideUpcoming: typeof rawCt.hideUpcoming === 'boolean' ? rawCt.hideUpcoming : false,
        hideMix: typeof rawCt.hideMix === 'boolean' ? rawCt.hideMix : false,
        hideWatched: typeof rawCt.hideWatched === 'boolean' ? rawCt.hideWatched : false,
        watchedMinPercent: clampPercent(rawCt.watchedMinPercent, 10),
        hideMembersOnly: typeof rawCt.hideMembersOnly === 'boolean' ? rawCt.hideMembersOnly : false
      }
    };
  }

  function createBuiltinProfiles() {
    return [
      createProfile({
        id: 'default',
        name: 'Varsayılan',
        description: 'Dengeli başlangıç: Shorts gizli, diğer tüm filtreler hazır.',
        displayMode: 'hide',
        contentTypes: {
          mode: 'blacklist',
          hideShorts: true,
          hideLive: false,
          hideLiveReplays: false,
          hideUpcoming: false,
          hideMix: false,
          hideWatched: false,
          watchedMinPercent: 10,
          hideMembersOnly: false
        }
      }),
      createProfile({
        id: 'focus',
        name: 'Odak / Ders Modu',
        description: 'Dikkat dağıtan eğlence, oyun, canlı yayınlar ve izlenmiş videoları gizler.',
        displayMode: 'hide',
        categories: {
          mode: 'blacklist',
          selected: ['gaming', 'entertainment', 'kids']
        },
        contentTypes: {
          mode: 'blacklist',
          hideShorts: true,
          hideLive: true,
          hideLiveReplays: true,
          hideUpcoming: true,
          hideMix: true,
          hideWatched: true,
          watchedMinPercent: 10,
          hideMembersOnly: true
        }
      }),
      createProfile({
        id: 'tech_edu',
        name: 'Sadece Yazılım & Eğitim',
        description: 'Kategori Beyaz Listesi: Yalnızca Yazılım & Teknoloji ve Eğitim & Bilim içerikleri.',
        displayMode: 'hide',
        categories: {
          mode: 'whitelist',
          selected: ['tech', 'education']
        },
        contentTypes: {
          mode: 'blacklist',
          hideShorts: true,
          hideLive: true,
          hideLiveReplays: false,
          hideUpcoming: true,
          hideMix: true,
          hideWatched: false,
          watchedMinPercent: 10,
          hideMembersOnly: false
        }
      }),
      createProfile({
        id: 'long_form',
        name: 'Uzun İçerik (30+ dk)',
        description: 'Süre Beyaz Listesi: Yalnızca 30 dakika ve üzeri derinlemesine videolar.',
        displayMode: 'hide',
        metrics: {
          durationMode: 'whitelist',
          minDurationSec: 30 * 60,
          maxDurationSec: null
        },
        contentTypes: {
          mode: 'blacklist',
          hideShorts: true,
          hideLive: true,
          hideLiveReplays: false,
          hideUpcoming: true,
          hideMix: true,
          hideWatched: false,
          watchedMinPercent: 10,
          hideMembersOnly: false
        }
      }),
      createProfile({
        id: 'quick_break',
        name: 'Kısa Mola (20 dk altı)',
        description: 'Süre Beyaz Listesi: 20 dakika ve altı videolar; canlı yayın ve tekrarları hariç.',
        displayMode: 'hide',
        metrics: {
          durationMode: 'whitelist',
          minDurationSec: 60,
          maxDurationSec: 20 * 60
        },
        contentTypes: {
          mode: 'blacklist',
          hideShorts: true,
          hideLive: true,
          hideLiveReplays: true,
          hideUpcoming: true,
          hideMix: true,
          hideWatched: true,
          watchedMinPercent: 50,
          hideMembersOnly: false
        }
      }),
      createProfile({
        id: 'no_streams',
        name: 'Yayın & Tekrar Temizleyici',
        description: 'Canlı yayınları, yayın tekrarlarını (VOD), 45 dk üstü uzun videoları ve Shorts\'ları engeller.',
        displayMode: 'hide',
        metrics: {
          durationMode: 'blacklist',
          minDurationSec: 45 * 60,
          maxDurationSec: null
        },
        contentTypes: {
          mode: 'blacklist',
          hideShorts: true,
          hideLive: true,
          hideLiveReplays: true,
          hideUpcoming: true,
          hideMix: false,
          hideWatched: true,
          watchedMinPercent: 25,
          hideMembersOnly: false
        }
      }),
      createProfile({
        id: 'fresh_only',
        name: 'Sadece Taze İçerik (30 Gün)',
        description: 'Son 30 gün içinde yayınlanmış, en az 1B izlenmeli güncel videolar.',
        displayMode: 'hide',
        metrics: {
          viewsMode: 'whitelist',
          minViews: 1000,
          maxViews: null,
          ageMode: 'whitelist',
          minAgeDays: null,
          maxAgeDays: 30
        },
        contentTypes: {
          mode: 'blacklist',
          hideShorts: true,
          hideLive: false,
          hideLiveReplays: false,
          hideUpcoming: false,
          hideMix: true,
          hideWatched: true,
          watchedMinPercent: 30,
          hideMembersOnly: false
        }
      }),
      createProfile({
        id: 'preview',
        name: 'Hafif / Önizleme (Bulanık)',
        description: 'Gizlemek yerine bulanıklaştırır ve sebep etiketiyle tek tıkla açmaya izin verir.',
        displayMode: 'blur',
        blurSettings: {
          showReason: true,
          allowReveal: true
        },
        contentTypes: {
          mode: 'blacklist',
          hideShorts: true,
          hideLive: false,
          hideLiveReplays: true,
          hideUpcoming: false,
          hideMix: true,
          hideWatched: true,
          watchedMinPercent: 50,
          hideMembersOnly: false
        }
      })
    ];
  }

  function createDefaultState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      enabled: true,
      theme: 'system',
      activeProfileId: 'default',
      profiles: createBuiltinProfiles()
    };
  }

  const exportsObj = {
    SCHEMA_VERSION,
    STORAGE_KEY,
    generateId,
    createKeywordRule,
    createProfile,
    createBuiltinProfiles,
    createDefaultState,
    toNullableNonNegNumber,
    clampPercent,
    normalizeFilterMode
  };

  YTFilter.defaults = exportsObj;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
