(function (root) {
  'use strict';

  const YTFilter = (root.YTFilter = root.YTFilter || {});
  const { storage, engine, dom, enricher } = YTFilter;

  if (!storage || !engine || !dom) return;

  let currentState = null;
  let compiledProfile = null;
  let configVersion = 0;
  let scanScheduled = false;
  let scanTimer = null;
  let observer = null;

  // Per-card cache: WeakMap<Element, { fingerprint, configVersion, action, reason, category }>
  const cardCache = new WeakMap();
  // Manual reveal tracking: WeakMap<Element, string (href)>
  const revealedCards = new WeakMap();

  let currentStats = {
    surface: 'other',
    totalScanned: 0,
    hiddenCount: 0,
    blurredCount: 0,
    filteredTotal: 0,
    byCategory: {
      whitelist: 0,
      contentType: 0,
      category: 0,
      keyword: 0,
      duration: 0,
      views: 0,
      age: 0
    }
  };

  function getActiveProfile() {
    return storage.getActiveProfile(currentState);
  }

  function removeBlurOverlay(el) {
    const existing = el.querySelector(':scope > .ytf-blur-overlay');
    if (existing) existing.remove();
  }

  function clearCardState(el) {
    if (el.hasAttribute('data-ytf-state')) {
      el.removeAttribute('data-ytf-state');
    }
    if (el.hasAttribute('data-ytf-reason')) {
      el.removeAttribute('data-ytf-reason');
    }
    removeBlurOverlay(el);
  }

  function clearAllFilteredNodes() {
    const nodes = document.querySelectorAll('[data-ytf-state]');
    for (let i = 0; i < nodes.length; i++) {
      clearCardState(nodes[i]);
    }
    document.documentElement.classList.remove('ytf-home-hide-active');
  }

  function renderBlurOverlay(el, reason, profile, meta, isRevealed) {
    let overlay = el.querySelector(':scope > .ytf-blur-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'ytf-blur-overlay';
      overlay.setAttribute('data-ytf-ui', '1');
      el.appendChild(overlay);
    }

    const showReason = !profile.blurSettings || profile.blurSettings.showReason !== false;
    const allowReveal = !profile.blurSettings || profile.blurSettings.allowReveal !== false;

    overlay.innerHTML = '';

    if (isRevealed) {
      overlay.classList.add('ytf-blur-overlay--revealed');
      if (allowReveal) {
        const rehideBtn = document.createElement('button');
        rehideBtn.type = 'button';
        rehideBtn.className = 'ytf-btn ytf-btn--rehide';
        rehideBtn.textContent = 'Tekrar Gizle';
        rehideBtn.setAttribute('data-ytf-ui', '1');
        rehideBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          revealedCards.delete(el);
          el.setAttribute('data-ytf-state', 'blurred');
          renderBlurOverlay(el, reason, profile, meta, false);
        });
        overlay.appendChild(rehideBtn);
      }
      return;
    }

    overlay.classList.remove('ytf-blur-overlay--revealed');

    const card = document.createElement('div');
    card.className = 'ytf-blur-card';
    card.setAttribute('data-ytf-ui', '1');

    const badge = document.createElement('div');
    badge.className = 'ytf-blur-badge';
    badge.textContent = showReason && reason ? reason : 'Filtrelendi';
    card.appendChild(badge);

    if (allowReveal) {
      const revealBtn = document.createElement('button');
      revealBtn.type = 'button';
      revealBtn.className = 'ytf-btn ytf-btn--reveal';
      revealBtn.textContent = 'Göster';
      revealBtn.setAttribute('data-ytf-ui', '1');
      revealBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        revealedCards.set(el, meta.href || meta.title || '1');
        el.setAttribute('data-ytf-state', 'revealed');
        renderBlurOverlay(el, reason, profile, meta, true);
      });
      card.appendChild(revealBtn);
    }

    overlay.appendChild(card);
  }

  function reportStatsToBackground() {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) return;
    try {
      chrome.runtime.sendMessage(
        {
          type: 'YTF_STATS_UPDATE',
          enabled: currentState ? currentState.enabled : false,
          stats: currentStats
        },
        () => {
          // Ignore unchecked runtime.lastError when worker wakes up
          void chrome.runtime.lastError;
        }
      );
    } catch (_) {
      // Extension context may be invalidated after reload
    }
  }

  function scanPage(forceReevaluate) {
    scanScheduled = false;
    if (!currentState) return;

    const surface = dom.detectSurface(window.location);
    const profile = getActiveProfile();

    const stats = {
      surface,
      totalScanned: 0,
      hiddenCount: 0,
      blurredCount: 0,
      filteredTotal: 0,
      byCategory: {
        whitelist: 0,
        contentType: 0,
        keyword: 0,
        duration: 0,
        views: 0,
        age: 0
      }
    };

    const isSurfaceActive =
      currentState.enabled &&
      ((surface === 'home' && profile.surfaces.home) ||
        (surface === 'watch' && profile.surfaces.watch));

    if (!isSurfaceActive) {
      clearAllFilteredNodes();
      currentStats = stats;
      reportStatsToBackground();
      return;
    }

    if (surface === 'home' && profile.displayMode === 'hide') {
      document.documentElement.classList.add('ytf-home-hide-active');
    } else {
      document.documentElement.classList.remove('ytf-home-hide-active');
    }

    const surfaceRoot = dom.getSurfaceRoot(surface, document);
    if (!surfaceRoot) {
      currentStats = stats;
      reportStatsToBackground();
      return;
    }

    if (!compiledProfile) {
      compiledProfile = engine.compileProfileRules(profile);
    }

    const cards = dom.findCards(surfaceRoot, surface);
    stats.totalScanned = cards.length;

    for (let i = 0; i < cards.length; i++) {
      const el = cards[i];
      const meta = dom.extractCardMetadata(el);
      if (!meta) continue;

      // Skip unhydrated empty cards (no title and not a shelf) so we don't misfire before YouTube binds data
      if (!meta.isShelf && !meta.title && !meta.isShorts && !meta.isMix) {
        continue;
      }

      const cached = cardCache.get(el);
      let result;

      if (
        !forceReevaluate &&
        cached &&
        cached.configVersion === configVersion &&
        cached.fingerprint === meta.fingerprint
      ) {
        result = cached.result;
      } else {
        result = engine.evaluateVideo(
          meta,
          profile,
          { enabled: currentState.enabled, surface },
          compiledProfile
        );
        cardCache.set(el, {
          configVersion,
          fingerprint: meta.fingerprint,
          result
        });

        if (result.action === 'hide') {
          removeBlurOverlay(el);
          el.setAttribute('data-ytf-state', 'hidden');
          if (result.reason) el.setAttribute('data-ytf-reason', result.reason);
        } else if (result.action === 'blur') {
          const revealKey = meta.href || meta.title || '1';
          const isRevealed = revealedCards.get(el) === revealKey;
          el.setAttribute('data-ytf-state', isRevealed ? 'revealed' : 'blurred');
          if (result.reason) el.setAttribute('data-ytf-reason', result.reason);
          renderBlurOverlay(el, result.reason, profile, meta, isRevealed);
        } else {
          clearCardState(el);
        }
      }

      if (result.matched) {
        stats.filteredTotal++;
        if (result.action === 'hide') stats.hiddenCount++;
        if (result.action === 'blur') stats.blurredCount++;
        if (result.category && stats.byCategory[result.category] !== undefined) {
          stats.byCategory[result.category]++;
        }
      }

      // Queue deep metadata enrichment when active profile needs official category, live replay, or missing metrics
      if (enricher && enricher.needsEnrichment(meta, profile)) {
        const shouldEnrich =
          !result.matched ||
          result.category === 'category' ||
          result.category === 'contentType';
        if (shouldEnrich) {
          enricher.requestEnrichment(meta.videoId).then((deepData) => {
            if (deepData) {
              scheduleScan(false);
            }
          });
        }
      }
    }

    stats.enrichingCount = enricher ? enricher.getPendingCount() : 0;
    currentStats = stats;
    reportStatsToBackground();
  }

  function scheduleScan(force) {
    if (force) {
      if (scanTimer) {
        clearTimeout(scanTimer);
        scanTimer = null;
      }
      scanScheduled = false;
      requestAnimationFrame(() => scanPage(true));
      return;
    }

    if (scanScheduled) return;
    scanScheduled = true;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      requestAnimationFrame(() => scanPage(false));
    }, 120);
  }

  function isOwnUiMutation(mutation) {
    if (mutation.target && mutation.target.closest && mutation.target.closest('[data-ytf-ui="1"]')) {
      return true;
    }
    if (mutation.addedNodes && mutation.addedNodes.length > 0) {
      let allOwn = true;
      for (let i = 0; i < mutation.addedNodes.length; i++) {
        const n = mutation.addedNodes[i];
        if (n.nodeType === 1 && n.getAttribute && n.getAttribute('data-ytf-ui') === '1') {
          continue;
        }
        allOwn = false;
        break;
      }
      if (allOwn && (!mutation.removedNodes || mutation.removedNodes.length === 0)) {
        return true;
      }
    }
    return false;
  }

  function startObserver() {
    if (observer) observer.disconnect();
    observer = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i++) {
        if (!isOwnUiMutation(mutations[i])) {
          scheduleScan(false);
          return;
        }
      }
    });

    observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  function applyNewState(nextState) {
    currentState = storage.sanitizeState(nextState);
    compiledProfile = engine.compileProfileRules(getActiveProfile());
    configVersion++;
    scheduleScan(true);
  }

  function setupListeners() {
    // YouTube SPA navigation hooks
    window.addEventListener('yt-navigate-finish', () => {
      configVersion++;
      scheduleScan(true);
      // Secondary delayed scan for async sidebar/feed hydration
      setTimeout(() => scheduleScan(false), 600);
    });

    window.addEventListener('yt-page-data-updated', () => {
      scheduleScan(false);
    });

    // Storage changes from popup or options page
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'local' && changes[storage.STORAGE_KEY]) {
          applyNewState(changes[storage.STORAGE_KEY].newValue);
        }
      });
    }

    // Popup requesting live stats for this tab
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (msg && msg.type === 'YTF_GET_STATS') {
          scanPage(false);
          sendResponse({ ok: true, stats: currentStats });
          return true;
        }
        if (msg && msg.type === 'YTF_FORCE_RESCAN') {
          configVersion++;
          scanPage(true);
          sendResponse({ ok: true, stats: currentStats });
          return true;
        }
        return false;
      });
    }
  }

  async function init() {
    try {
      if (enricher && enricher.loadPersistentCache) {
        await enricher.loadPersistentCache();
      }
      const state = await storage.loadState();
      currentState = state;
      compiledProfile = engine.compileProfileRules(getActiveProfile());
      setupListeners();
      startObserver();
      scanPage(true);
      setTimeout(() => scanPage(false), 800);
    } catch (err) {
      console.error('[YouTube Kapsamlı Filtre] Başlatma hatası:', err);
    }
  }

  init();
})(typeof globalThis !== 'undefined' ? globalThis : self);
