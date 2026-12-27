(function (root) {
  'use strict';

  const YTFilter = (root.YTFilter = root.YTFilter || {});
  const parsers =
    YTFilter.parsers ||
    (typeof require !== 'undefined' ? require('../shared/parsers.js') : null);
  const categoriesMod =
    YTFilter.categories ||
    (typeof require !== 'undefined' ? require('../shared/categories.js') : null);
  const enricher =
    YTFilter.enricher ||
    (typeof require !== 'undefined' ? require('./metadata-enricher.js') : null);

  function detectSurface(loc) {
    const locationObj = loc || (typeof window !== 'undefined' ? window.location : null);
    if (!locationObj) return 'other';
    const path = (locationObj.pathname || '').replace(/\/+$/, '') || '/';
    if (path === '/') return 'home';
    if (path === '/watch') return 'watch';
    return 'other';
  }

  function getSurfaceRoot(surface, doc) {
    const d = doc || document;
    if (surface === 'home') {
      return (
        d.querySelector('ytd-browse[page-subtype="home"]:not([hidden])') ||
        d.querySelector('ytd-browse[page-subtype="home"]') ||
        d.querySelector('ytm-browse')
      );
    }
    if (surface === 'watch') {
      return (
        d.querySelector('ytd-watch-flexy #related ytd-watch-next-secondary-results-renderer') ||
        d.querySelector('ytd-watch-flexy #related') ||
        d.querySelector('ytd-watch-next-secondary-results-renderer') ||
        d.querySelector('ytm-item-section-renderer[section-identifier="related-items"]')
      );
    }
    return null;
  }

  function isShortsShelfElement(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'ytd-reel-shelf-renderer') return true;
    if (tag === 'ytd-rich-shelf-renderer' && el.hasAttribute('is-shorts')) return true;
    if (tag === 'ytd-rich-section-renderer') {
      if (el.querySelector('ytd-rich-shelf-renderer[is-shorts], ytd-reel-shelf-renderer, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2')) {
        return true;
      }
      const shelfHeading = el.querySelector('#title, h2');
      if (shelfHeading && /^shorts$/i.test((shelfHeading.textContent || '').trim())) {
        return true;
      }
      const gridShelf = el.querySelector('grid-shelf-view-model');
      if (gridShelf && gridShelf.querySelector('a[href*="/shorts/"]')) {
        return true;
      }
    }
    if (tag === 'grid-shelf-view-model') {
      if (el.querySelector('a[href*="/shorts/"], ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2')) {
        return true;
      }
    }
    return false;
  }

  function isAdElement(el) {
    if (!el) return false;
    const tag = el.tagName ? el.tagName.toLowerCase() : '';
    if (tag.includes('ad-slot') || tag.includes('promoted')) return true;
    return Boolean(el.querySelector('ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ad-badge-view-model'));
  }

  function findCards(surfaceRoot, surface) {
    if (!surfaceRoot) return [];
    const results = [];
    const seen = new Set();

    function addUnique(el) {
      if (!el || seen.has(el)) return;
      seen.add(el);
      results.push(el);
    }

    if (surface === 'home') {
      const sections = surfaceRoot.querySelectorAll('ytd-rich-section-renderer');
      for (let i = 0; i < sections.length; i++) {
        if (isShortsShelfElement(sections[i])) {
          addUnique(sections[i]);
        }
      }

      const items = surfaceRoot.querySelectorAll('ytd-rich-item-renderer, ytm-rich-item-renderer');
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (isAdElement(item)) continue;
        const parentSection = item.closest('ytd-rich-section-renderer');
        if (parentSection && seen.has(parentSection)) continue;
        addUnique(item);
      }
      return results;
    }

    if (surface === 'watch') {
      const shelves = surfaceRoot.querySelectorAll('ytd-reel-shelf-renderer, grid-shelf-view-model');
      for (let i = 0; i < shelves.length; i++) {
        if (isShortsShelfElement(shelves[i])) {
          addUnique(shelves[i]);
        }
      }

      const selectors = [
        'ytd-compact-video-renderer',
        'ytd-compact-radio-renderer',
        'ytd-compact-playlist-renderer',
        'ytd-compact-movie-renderer',
        'yt-lockup-view-model',
        'ytm-video-with-context-renderer'
      ].join(', ');

      const items = surfaceRoot.querySelectorAll(selectors);
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (isAdElement(item)) continue;
        const ancestor = item.parentElement && item.parentElement.closest(
          'ytd-compact-video-renderer, ytd-compact-radio-renderer, ytd-compact-playlist-renderer, ytd-compact-movie-renderer, ytd-reel-shelf-renderer, grid-shelf-view-model'
        );
        if (ancestor) continue;
        addUnique(item);
      }
      return results;
    }

    return results;
  }

  function getFirstText(el, selectors) {
    for (let i = 0; i < selectors.length; i++) {
      const node = el.querySelector(selectors[i]);
      if (node) {
        const txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt) return txt;
      }
    }
    return '';
  }

  function getPrimaryHref(el) {
    const linkSelectors = [
      'a#video-title-link[href]',
      'a#video-title[href]',
      'a.yt-lockup-metadata-view-model-wiz__title[href]',
      'a.yt-lockup-metadata-view-model__title[href]',
      'h3 a[href]',
      'a#thumbnail[href]',
      'a.yt-lockup-view-model-wiz__content-image[href]',
      'a.yt-lockup-view-model__content-image[href]',
      'a[href*="/watch"]',
      'a[href*="/shorts/"]',
      'a[href*="/playlist"]'
    ];
    for (let i = 0; i < linkSelectors.length; i++) {
      const a = el.querySelector(linkSelectors[i]);
      if (a && a.getAttribute('href')) {
        return a.getAttribute('href');
      }
    }
    return '';
  }

  function extractWatchedPercent(el) {
    const progressSelectors = [
      'ytd-thumbnail-overlay-resume-playback-renderer #progress',
      '.ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment',
      '.yt-thumbnail-overlay-progress-bar-view-model-wiz__progress-bar',
      'yt-thumbnail-overlay-progress-bar-view-model [style*="width"]'
    ];
    for (let i = 0; i < progressSelectors.length; i++) {
      const bar = el.querySelector(progressSelectors[i]);
      if (bar) {
        const widthStr = (bar.style && bar.style.width) || bar.getAttribute('style') || '';
        const m = widthStr.match(/width\s*:\s*([\d.]+)%|^([\d.]+)%$/i);
        if (m) {
          const pct = parseFloat(m[1] || m[2]);
          if (Number.isFinite(pct) && pct > 0) {
            return Math.min(100, pct);
          }
        }
      }
    }
    return null;
  }

  function extractCardMetadata(el) {
    if (!el) return null;

    if (isShortsShelfElement(el)) {
      return {
        isShelf: true,
        href: '/shorts/',
        title: 'Shorts Rafı',
        channelName: '',
        durationSec: null,
        views: null,
        ageDays: null,
        isShorts: true,
        isLive: false,
        isLiveReplay: false,
        isUpcoming: false,
        isMix: false,
        isWatched: false,
        watchedPercent: 0,
        isMembersOnly: false,
        detectedCategories: [],
        fingerprint: 'shelf:shorts'
      };
    }

    const tag = el.tagName ? el.tagName.toLowerCase() : '';
    const href = getPrimaryHref(el);
    const videoId = enricher ? enricher.extractVideoId(href) : null;
    const isTurkishDoc =
      typeof document !== 'undefined' &&
      document.documentElement &&
      /^tr\b/i.test(document.documentElement.lang || '');

    const title =
      getFirstText(el, [
        '#video-title',
        '#video-title-link',
        'a.yt-lockup-metadata-view-model-wiz__title',
        'a.yt-lockup-metadata-view-model__title',
        'h3 a',
        'h3 .yt-core-attributed-string',
        '.shortsLockupViewModelHostMetadataTitle',
        'span#video-title'
      ]) ||
      (el.querySelector('a#video-title-link, a#video-title, h3 a') &&
        (el.querySelector('a#video-title-link, a#video-title, h3 a').getAttribute('title') || '')) ||
      '';

    const channelName = getFirstText(el, [
      'ytd-channel-name #text',
      'ytd-channel-name a',
      '#channel-name #text',
      '.yt-content-metadata-view-model-wiz__metadata-row:first-child a',
      '.yt-content-metadata-view-model__metadata-row:first-child a',
      '.yt-content-metadata-view-model-wiz__metadata-row:first-child span[role="text"]',
      '.yt-content-metadata-view-model__metadata-row:first-child span[role="text"]'
    ]);

    const ariaNode = el.querySelector(
      'a#video-title-link[aria-label], a#video-title[aria-label], #video-title[aria-label], a.yt-lockup-metadata-view-model-wiz__title[aria-label], a.yt-lockup-metadata-view-model__title[aria-label], h3 a[aria-label]'
    );
    const ariaLabel = ariaNode ? ariaNode.getAttribute('aria-label') || '' : '';

    const badgeNodes = el.querySelectorAll(
      'ytd-thumbnail-overlay-time-status-renderer, badge-shape, .badge-shape-wiz__text, .yt-badge-shape__text, ytd-badge-supported-renderer, yt-thumbnail-badge-view-model'
    );
    const badgeTexts = [];
    let durationSec = null;

    for (let i = 0; i < badgeNodes.length; i++) {
      const txt = (badgeNodes[i].textContent || '').replace(/\s+/g, ' ').trim();
      if (!txt) continue;
      badgeTexts.push(txt);
      if (durationSec === null) {
        const parsedDur = parsers.parseDuration(txt);
        if (parsedDur !== null) {
          durationSec = parsedDur;
        }
      }
    }

    if (durationSec === null && ariaLabel) {
      durationSec = parsers.parseDurationFromAria(ariaLabel);
    }

    const metaNodes = el.querySelectorAll(
      '#metadata-line span, .inline-metadata-item, .yt-content-metadata-view-model-wiz__metadata-text, .yt-content-metadata-view-model__metadata-text, yt-content-metadata-view-model span[role="text"]'
    );
    const metaTexts = [];
    let views = null;
    let ageDays = null;

    for (let i = 0; i < metaNodes.length; i++) {
      const fullTxt = (metaNodes[i].textContent || '').replace(/\s+/g, ' ').trim();
      if (!fullTxt) continue;
      metaTexts.push(fullTxt);

      // Split combined compact metadata like "47 B • 5 yıl önce"
      const parts = fullTxt.split(/[•·]/).map((s) => s.trim()).filter(Boolean);
      for (let p = 0; p < parts.length; p++) {
        const part = parts[p];
        if (views === null) {
          const v = parsers.parseViewCount(part);
          if (v !== null) views = v;
        }
        if (ageDays === null) {
          const a = parsers.parsePublishAgeDays(part);
          if (a !== null) ageDays = a;
        }
      }
    }

    // Second pass for compact views without "görüntüleme"/"views" text (e.g. "47 B", "1,3 Mn", "115")
    if (views === null && parsers.parseCompactViewCount) {
      for (let i = 0; i < metaTexts.length; i++) {
        const parts = metaTexts[i].split(/[•·]/).map((s) => s.trim()).filter(Boolean);
        for (let p = 0; p < parts.length; p++) {
          const part = parts[p];
          if (channelName && part === channelName) continue;
          const cv = parsers.parseCompactViewCount(part, isTurkishDoc);
          if (cv !== null) {
            views = cv;
            break;
          }
        }
        if (views !== null) break;
      }
    }

    if (ariaLabel) {
      if (views === null) {
        const vAria = parsers.parseViewCount(ariaLabel);
        if (vAria !== null) views = vAria;
      }
      if (ageDays === null) {
        const aAria = parsers.parsePublishAgeDays(ariaLabel);
        if (aAria !== null) ageDays = aAria;
      }
    }

    const joinedBadges = badgeTexts.join(' | ');
    const joinedMeta = metaTexts.join(' | ');

    const isShorts =
      href.includes('/shorts/') ||
      Boolean(
        el.querySelector(
          'ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, ytd-reel-item-renderer, [overlay-style="SHORTS"]'
        )
      ) ||
      /\bshorts\b/i.test(joinedBadges);

    const isLive =
      Boolean(
        el.querySelector(
          '[overlay-style="LIVE"], .badge-style-type-live-now-alternate, .badge-style-type-live-now, .yt-badge-shape--live, .badge-shape-wiz--thumbnail-live'
        )
      ) ||
      /(?:^|\|\s*)(live|canl[ıi])(?:\s*\||$)/i.test(joinedBadges) ||
      /(?:^|[\s|])(watching|kişi izliyor|izleyici)(?=$|[\s|.,])/i.test(joinedMeta);

    const isLiveReplay =
      !isLive &&
      (parsers.isLiveReplayText(joinedMeta) ||
        parsers.isLiveReplayText(joinedBadges) ||
        parsers.isLiveReplayText(ariaLabel));

    const isUpcoming =
      Boolean(el.querySelector('[overlay-style="UPCOMING"], .badge-style-type-starting-soon')) ||
      /(?:^|[\s|])(upcoming|premiere|premiering|scheduled|yak[ıi]nda|i̇?lk gösterim|planland[ıi])(?=$|[\s|.,])/i.test(
        joinedBadges + ' ' + joinedMeta
      );

    const isMix =
      tag === 'ytd-compact-radio-renderer' ||
      tag === 'ytd-radio-renderer' ||
      tag === 'ytd-compact-playlist-renderer' ||
      tag === 'ytd-playlist-renderer' ||
      href.includes('list=RD') ||
      href.includes('start_radio=1') ||
      href.includes('/playlist?list=') ||
      Boolean(
        el.querySelector(
          'yt-collections-stack, yt-collection-thumbnail-view-model, ytd-thumbnail-overlay-bottom-panel-renderer'
        )
      ) ||
      /(?:^|\|\s*)(mix|miks)(?:\s*\||$)/i.test(joinedBadges) ||
      /^(mix|miks)\s*[-–—]/i.test(title);

    const isMembersOnly =
      Boolean(
        el.querySelector(
          '.badge-style-type-members-only, .yt-badge-shape--commerce, .badge-shape-wiz--commerce'
        )
      ) ||
      /(?:^|[\s|])(members only|members first|üyelere özel|önce üyelere)(?=$|[\s|.,])/i.test(
        joinedBadges + ' ' + joinedMeta
      );

    const isPodcast =
      /(?:^|\|\s*)podcasts?(?:\s*\||$)/i.test(joinedBadges) ||
      Boolean(el.querySelector('[aria-label*="Podcast" i], ytd-thumbnail-overlay-bottom-panel-renderer[icon-type="PODCAST"]'));

    const watchedPct = extractWatchedPercent(el);
    const isWatched = watchedPct !== null && watchedPct > 0;

    let baseMeta = {
      isShelf: false,
      videoId,
      href,
      title,
      channelName,
      durationSec,
      views,
      ageDays,
      isShorts,
      isLive,
      isLiveReplay,
      isUpcoming,
      isMix,
      isPodcast,
      isWatched,
      watchedPercent: watchedPct || 0,
      isMembersOnly,
      ytCategory: null,
      tags: [],
      description: '',
      deepEnriched: false
    };

    baseMeta.detectedCategories = categoriesMod
      ? categoriesMod.detectCategories(baseMeta, parsers.textIncludes)
      : [];

    baseMeta.fingerprint = [
      videoId || href,
      title,
      channelName,
      durationSec,
      views,
      ageDays !== null ? ageDays.toFixed(3) : '',
      isShorts ? 1 : 0,
      isLive ? 1 : 0,
      isLiveReplay ? 1 : 0,
      isUpcoming ? 1 : 0,
      isMix ? 1 : 0,
      isPodcast ? 1 : 0,
      isMembersOnly ? 1 : 0,
      isWatched ? Math.round(watchedPct) : 0
    ].join('|');

    // Synchronously apply already-cached deep metadata if present
    if (enricher && videoId) {
      const cachedDeep = enricher.getCached(videoId);
      if (cachedDeep) {
        baseMeta = enricher.mergeDeepIntoMeta(
          baseMeta,
          cachedDeep,
          categoriesMod,
          parsers.textIncludes
        );
      }
    }

    return baseMeta;
  }

  const exportsObj = {
    detectSurface,
    getSurfaceRoot,
    isShortsShelfElement,
    findCards,
    extractCardMetadata
  };

  YTFilter.dom = exportsObj;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
