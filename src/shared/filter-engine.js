(function (root) {
  'use strict';

  const YTFilter = (root.YTFilter = root.YTFilter || {});
  const parsers =
    YTFilter.parsers ||
    (typeof require !== 'undefined' ? require('./parsers.js') : null);
  const categoriesMod =
    YTFilter.categories ||
    (typeof require !== 'undefined' ? require('./categories.js') : null);

  function validateRegex(pattern, flags) {
    const raw = String(pattern || '').trim();
    if (!raw) {
      return { valid: false, error: 'Regex deseni boş olamaz.' };
    }
    if (raw.length > 500) {
      return { valid: false, error: 'Regex deseni çok uzun (en fazla 500 karakter).' };
    }
    const safeFlags = typeof flags === 'string' ? flags.replace(/[^gimsu]/g, '') : 'i';
    try {
      const regex = new RegExp(raw, safeFlags || 'i');
      return { valid: true, regex };
    } catch (err) {
      return { valid: false, error: err && err.message ? err.message : 'Geçersiz Regex deseni.' };
    }
  }

  function compileRule(rule) {
    if (!rule || rule.enabled === false) return null;
    const pattern = String(rule.pattern || '').trim();
    if (!pattern) return null;

    if (rule.isRegex) {
      let rawPattern = pattern;
      let flags = 'i';
      const slashMatch = pattern.match(/^\/(.+)\/([gimsu]*)$/);
      if (slashMatch) {
        rawPattern = slashMatch[1];
        flags = slashMatch[2] || 'i';
      }
      const checked = validateRegex(rawPattern, flags);
      if (!checked.valid) return null;
      const re = checked.regex;
      return {
        id: rule.id || null,
        pattern,
        isRegex: true,
        test(title) {
          if (!title) return false;
          re.lastIndex = 0;
          return re.test(title);
        }
      };
    }

    return {
      id: rule.id || null,
      pattern,
      isRegex: false,
      test(title) {
        return parsers.textIncludes(title, pattern);
      }
    };
  }

  function compileProfileRules(profile) {
    const kw = (profile && profile.keywords) || {};
    const blacklist = (kw.blacklist || []).map(compileRule).filter(Boolean);
    const whitelist = (kw.whitelist || []).map(compileRule).filter(Boolean);
    return {
      blacklist,
      whitelist,
      whitelistMode: kw.whitelistMode === 'strict' ? 'strict' : 'override'
    };
  }

  function makeBlocked(profile, category, reason) {
    return {
      matched: true,
      action: profile && profile.displayMode === 'blur' ? 'blur' : 'hide',
      category,
      reason
    };
  }

  function makeAllowed() {
    return {
      matched: false,
      action: 'allow',
      category: null,
      reason: null
    };
  }

  function evaluateRangeMetric(value, minVal, maxVal, mode, label, formatFn) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    const hasMin = minVal !== null && minVal !== undefined;
    const hasMax = maxVal !== null && maxVal !== undefined;
    if (!hasMin && !hasMax) return null;

    if (mode === 'blacklist') {
      const inBlockedRange = (!hasMin || value >= minVal) && (!hasMax || value <= maxVal);
      if (inBlockedRange) {
        if (hasMin && hasMax) {
          return `${label} ${formatFn(minVal)}–${formatFn(maxVal)} arası (Kara liste)`;
        }
        if (hasMin) {
          return `${label} ≥ ${formatFn(minVal)} (Kara liste)`;
        }
        return `${label} ≤ ${formatFn(maxVal)} (Kara liste)`;
      }
      return null;
    }

    // Default: whitelist (allowed range [min, max])
    if (hasMin && value < minVal) {
      return `${label} < ${formatFn(minVal)}`;
    }
    if (hasMax && value > maxVal) {
      return `${label} > ${formatFn(maxVal)}`;
    }
    return null;
  }

  function evaluateContentTypes(meta, ct) {
    if (!ct) return null;
    const mode = ct.mode === 'whitelist' ? 'whitelist' : 'blacklist';

    const watchedThreshold = typeof ct.watchedMinPercent === 'number' ? ct.watchedMinPercent : 10;
    const watchedPct = typeof meta.watchedPercent === 'number' ? meta.watchedPercent : 100;
    const isWatchedMatch = Boolean(meta.isWatched) && (watchedThreshold <= 0 || watchedPct >= watchedThreshold);

    const checks = [
      { enabled: Boolean(ct.hideShorts), hit: Boolean(meta.isShorts), label: 'Shorts içeriği' },
      { enabled: Boolean(ct.hideLive), hit: Boolean(meta.isLive), label: 'Canlı yayın' },
      { enabled: Boolean(ct.hideLiveReplays), hit: Boolean(meta.isLiveReplay), label: 'Canlı yayın tekrarı' },
      { enabled: Boolean(ct.hideUpcoming), hit: Boolean(meta.isUpcoming), label: 'Yaklaşan / İlk gösterim' },
      { enabled: Boolean(ct.hideMix), hit: Boolean(meta.isMix), label: 'Mix / Oynatma listesi' },
      { enabled: Boolean(ct.hideMembersOnly), hit: Boolean(meta.isMembersOnly), label: 'Üyelere özel içerik' },
      { enabled: Boolean(ct.hideWatched), hit: isWatchedMatch, label: `İzlenmiş video (%${Math.round(watchedPct)})` }
    ];

    const activeChecks = checks.filter((c) => c.enabled);
    if (activeChecks.length === 0) return null;

    if (mode === 'whitelist') {
      const anyHit = activeChecks.some((c) => c.hit);
      if (!anyHit) {
        return 'İçerik türü beyaz listesi dışında';
      }
      return null;
    }

    // Blacklist mode: block any selected content type that hits
    for (let i = 0; i < activeChecks.length; i++) {
      if (activeChecks[i].hit) {
        return activeChecks[i].label;
      }
    }
    return null;
  }

  function evaluateCategories(meta, catCfg) {
    if (!catCfg || !Array.isArray(catCfg.selected) || catCfg.selected.length === 0) return null;
    if (meta.isShelf) return null;

    const detected =
      Array.isArray(meta.detectedCategories)
        ? meta.detectedCategories
        : categoriesMod.detectCategories(meta, parsers.textIncludes);

    const mode = catCfg.mode === 'whitelist' ? 'whitelist' : 'blacklist';
    const selectedSet = new Set(catCfg.selected);

    if (mode === 'whitelist') {
      const matchedId = detected.find((id) => selectedSet.has(id));
      if (!matchedId) {
        return 'Seçili kategoriler dışında';
      }
      return null;
    }

    // Blacklist mode
    const blockedId = detected.find((id) => selectedSet.has(id));
    if (blockedId) {
      return `Kategori: ${categoriesMod.getCategoryName(blockedId)}`;
    }
    return null;
  }

  function evaluateVideo(videoMeta, profile, context, precompiled) {
    const ctx = context || {};
    if (ctx.enabled === false) return makeAllowed();
    if (!profile) return makeAllowed();

    const surface = ctx.surface || 'home';
    const surfaces = profile.surfaces || { home: true, watch: true };
    if (surface === 'home' && !surfaces.home) return makeAllowed();
    if (surface === 'watch' && !surfaces.watch) return makeAllowed();
    if (surface !== 'home' && surface !== 'watch') return makeAllowed();

    const meta = videoMeta || {};
    const title = String(meta.title || '').trim();
    const compiled = precompiled || compileProfileRules(profile);

    // 1. Keyword Whitelist check
    if (compiled.whitelist.length > 0) {
      const matchedWhite = compiled.whitelist.find((r) => r.test(title));
      if (compiled.whitelistMode === 'override' && matchedWhite) {
        return makeAllowed();
      }
      if (compiled.whitelistMode === 'strict' && !matchedWhite) {
        return makeBlocked(profile, 'whitelist', 'Beyaz liste ile eşleşmedi');
      }
    }

    // 2. Content Type filters (Blacklist or Whitelist)
    const ctReason = evaluateContentTypes(meta, profile.contentTypes);
    if (ctReason) {
      return makeBlocked(profile, 'contentType', ctReason);
    }

    // 3. Category filters (Blacklist or Whitelist)
    const catReason = evaluateCategories(meta, profile.categories);
    if (catReason) {
      return makeBlocked(profile, 'category', catReason);
    }

    // 4. Keyword / Regex Blacklist
    for (let i = 0; i < compiled.blacklist.length; i++) {
      const rule = compiled.blacklist[i];
      if (rule.test(title)) {
        const label = rule.isRegex ? `Regex: ${rule.pattern}` : `Anahtar kelime: "${rule.pattern}"`;
        return makeBlocked(profile, 'keyword', label);
      }
    }

    // 5. Metric filters (each supports Whitelist [allowed range] or Blacklist [blocked range])
    const m = profile.metrics || {};

    const durReason = evaluateRangeMetric(
      meta.durationSec,
      m.minDurationSec,
      m.maxDurationSec,
      m.durationMode || 'whitelist',
      'Süre',
      parsers.formatDurationShort
    );
    if (durReason) {
      return makeBlocked(profile, 'duration', durReason);
    }

    const viewsReason = evaluateRangeMetric(
      meta.views,
      m.minViews,
      m.maxViews,
      m.viewsMode || 'whitelist',
      'İzlenme',
      parsers.formatViewsShort
    );
    if (viewsReason) {
      return makeBlocked(profile, 'views', viewsReason);
    }

    const ageReason = evaluateRangeMetric(
      meta.ageDays,
      m.minAgeDays,
      m.maxAgeDays,
      m.ageMode || 'whitelist',
      'Yayın yaşı',
      (d) => `${d} gün`
    );
    if (ageReason) {
      return makeBlocked(profile, 'age', ageReason);
    }

    return makeAllowed();
  }

  const exportsObj = {
    validateRegex,
    compileRule,
    compileProfileRules,
    evaluateVideo
  };

  YTFilter.engine = exportsObj;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
