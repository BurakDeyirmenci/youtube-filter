(function () {
  'use strict';

  const { categories, defaults, storage } = globalThis.YTFilter;

  let state = null;

  const els = {
    masterToggle: document.getElementById('master-toggle'),
    themeToggle: document.getElementById('theme-toggle'),
    themeIcon: document.getElementById('theme-icon'),
    statusSubtitle: document.getElementById('status-subtitle'),
    controlsBody: document.getElementById('controls-body'),
    profileSelect: document.getElementById('profile-select'),
    profileDesc: document.getElementById('profile-desc'),
    surfaceHome: document.getElementById('surface-home'),
    surfaceWatch: document.getElementById('surface-watch'),
    modeHide: document.getElementById('mode-hide'),
    modeBlur: document.getElementById('mode-blur'),
    ctModeBtns: Array.from(document.querySelectorAll('[data-ct-mode]')),
    ctButtons: Array.from(document.querySelectorAll('[data-ct]')),
    durModeBtns: Array.from(document.querySelectorAll('[data-dur-mode]')),
    quickMinDur: document.getElementById('quick-min-dur'),
    quickMaxDur: document.getElementById('quick-max-dur'),
    durPresetBtns: Array.from(document.querySelectorAll('[data-dur-preset]')),
    durSummary: document.getElementById('dur-summary'),
    catModeBtns: Array.from(document.querySelectorAll('[data-cat-mode]')),
    categoryChips: document.getElementById('category-chips'),
    quickForm: document.getElementById('quick-keyword-form'),
    quickInput: document.getElementById('quick-keyword'),
    quickFeedback: document.getElementById('quick-feedback'),
    statsSurfaceLabel: document.getElementById('stats-surface-label'),
    statsFiltered: document.getElementById('stats-filtered'),
    statsDesc: document.getElementById('stats-desc'),
    statsBreakdown: document.getElementById('stats-breakdown'),
    rescanBtn: document.getElementById('rescan-btn'),
    openOptionsBtn: document.getElementById('open-options-btn')
  };

  const CATEGORY_LABELS = {
    contentType: 'İçerik Türü',
    category: 'Kategori',
    keyword: 'Kelime/Regex',
    duration: 'Süre',
    views: 'İzlenme',
    age: 'Tarih',
    whitelist: 'Beyaz Liste'
  };

  const SURFACE_LABELS = {
    home: 'Ana Sayfa (Aktif Sekme)',
    watch: 'Yan Öneriler (Aktif Sekme)',
    other: 'Diğer YouTube Sayfası'
  };

  const THEME_META = {
    system: { icon: '🌓', title: 'Tema: Sistem (Açık moda geçmek için tıklayın)' },
    light: { icon: '☀️', title: 'Tema: Açık (Koyu moda geçmek için tıklayın)' },
    dark: { icon: '🌙', title: 'Tema: Koyu (Sistem temasına geçmek için tıklayın)' }
  };

  function getActiveProfile() {
    return storage.getActiveProfile(state);
  }

  function applyTheme(theme) {
    const t = storage.sanitizeTheme(theme);
    document.documentElement.setAttribute('data-theme', t);
    const meta = THEME_META[t];
    els.themeIcon.textContent = meta.icon;
    els.themeToggle.title = meta.title;
  }

  function describeDurationRule(m) {
    const minM = m.minDurationSec !== null ? m.minDurationSec / 60 : null;
    const maxM = m.maxDurationSec !== null ? m.maxDurationSec / 60 : null;
    if (minM === null && maxM === null) return 'Süre sınırı yok.';

    const isBl = m.durationMode === 'blacklist';
    if (minM !== null && maxM !== null) {
      return isBl
        ? `${minM}–${maxM} dk arasındaki videolar engellenir.`
        : `Yalnızca ${minM}–${maxM} dk arasındaki videolar gösterilir.`;
    }
    if (minM !== null) {
      return isBl
        ? `${minM} dk ve üzeri videolar engellenir.`
        : `Yalnızca ${minM} dk ve üzeri videolar gösterilir.`;
    }
    return isBl
      ? `${maxM} dk ve altı videolar engellenir.`
      : `Yalnızca ${maxM} dk ve altı videolar gösterilir.`;
  }

  function renderModeSeg(buttons, currentMode, attrName) {
    buttons.forEach((btn) => {
      const m = btn.getAttribute(attrName);
      btn.classList.remove('active-bl', 'active-wl');
      if (m === currentMode) {
        btn.classList.add(m === 'whitelist' ? 'active-wl' : 'active-bl');
      }
    });
  }

  function renderCategories(profile) {
    els.categoryChips.innerHTML = '';
    const selectedSet = new Set(profile.categories.selected || []);
    const isWl = profile.categories.mode === 'whitelist';

    categories.BUILTIN_CATEGORIES.forEach((cat) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      if (selectedSet.has(cat.id)) {
        btn.classList.add(isWl ? 'active-wl' : 'active');
      }
      btn.textContent = cat.name;
      btn.addEventListener('click', async () => {
        const p = getActiveProfile();
        const set = new Set(p.categories.selected || []);
        if (set.has(cat.id)) set.delete(cat.id);
        else set.add(cat.id);
        p.categories.selected = Array.from(set);
        await persistAndRender();
      });
      els.categoryChips.appendChild(btn);
    });
  }

  function render() {
    if (!state) return;
    const profile = getActiveProfile();

    applyTheme(state.theme);

    els.masterToggle.checked = state.enabled;
    els.statusSubtitle.textContent = state.enabled ? `Aktif · ${profile.name}` : 'Duraklatıldı';
    els.statusSubtitle.classList.toggle('paused', !state.enabled);
    els.controlsBody.classList.toggle('is-disabled', !state.enabled);

    els.profileSelect.innerHTML = '';
    state.profiles.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      if (p.id === state.activeProfileId) opt.selected = true;
      els.profileSelect.appendChild(opt);
    });
    els.profileDesc.textContent = profile.description || '';
    els.profileDesc.hidden = !profile.description;

    els.surfaceHome.classList.toggle('active', Boolean(profile.surfaces.home));
    els.surfaceWatch.classList.toggle('active', Boolean(profile.surfaces.watch));

    els.modeHide.classList.toggle('active', profile.displayMode !== 'blur');
    els.modeBlur.classList.toggle('active', profile.displayMode === 'blur');

    // Content Types
    const ctIsWl = profile.contentTypes.mode === 'whitelist';
    renderModeSeg(els.ctModeBtns, profile.contentTypes.mode, 'data-ct-mode');
    els.ctButtons.forEach((btn) => {
      const key = btn.getAttribute('data-ct');
      const on = Boolean(profile.contentTypes[key]);
      btn.classList.remove('active', 'active-wl');
      if (on) btn.classList.add(ctIsWl ? 'active-wl' : 'active');
    });

    // Duration
    renderModeSeg(els.durModeBtns, profile.metrics.durationMode, 'data-dur-mode');
    els.quickMinDur.value =
      profile.metrics.minDurationSec !== null ? String(profile.metrics.minDurationSec / 60) : '';
    els.quickMaxDur.value =
      profile.metrics.maxDurationSec !== null ? String(profile.metrics.maxDurationSec / 60) : '';
    els.durSummary.textContent = describeDurationRule(profile.metrics);

    // Categories
    renderModeSeg(els.catModeBtns, profile.categories.mode, 'data-cat-mode');
    renderCategories(profile);
  }

  async function persistAndRender() {
    state = await storage.saveState(state);
    render();
    setTimeout(() => fetchActiveTabStats(false), 180);
  }

  function renderStats(stats, errorMessage) {
    els.statsBreakdown.innerHTML = '';

    if (errorMessage || !stats) {
      els.statsSurfaceLabel.textContent = 'Aktif Sekme';
      els.statsFiltered.textContent = '—';
      els.statsDesc.textContent = errorMessage || 'YouTube ana sayfa veya video açık değil';
      return;
    }

    els.statsSurfaceLabel.textContent = SURFACE_LABELS[stats.surface] || 'Aktif Sekme';

    if (stats.surface === 'other') {
      els.statsFiltered.textContent = '0';
      els.statsDesc.textContent = 'Bu sayfada filtreleme uygulanmaz';
      return;
    }

    els.statsFiltered.textContent = String(stats.filteredTotal || 0);
    const enrichNote = stats.enrichingCount > 0 ? ` · ${stats.enrichingCount} analiz ediliyor...` : '';
    els.statsDesc.textContent = `/ ${stats.totalScanned || 0} kart tarandı${enrichNote}`;

    const byCat = stats.byCategory || {};
    Object.keys(CATEGORY_LABELS).forEach((cat) => {
      const count = byCat[cat] || 0;
      if (count > 0) {
        const pill = document.createElement('span');
        pill.className = 'stat-pill';
        pill.textContent = `${CATEGORY_LABELS[cat]}: ${count}`;
        els.statsBreakdown.appendChild(pill);
      }
    });
  }

  function fetchActiveTabStats(forceRescan) {
    if (typeof chrome === 'undefined' || !chrome.tabs) return;
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || tab.id === undefined) {
        renderStats(null, 'Aktif sekme bulunamadı');
        return;
      }
      chrome.tabs.sendMessage(
        tab.id,
        { type: forceRescan ? 'YTF_FORCE_RESCAN' : 'YTF_GET_STATS' },
        (response) => {
          if (chrome.runtime.lastError || !response || !response.ok) {
            renderStats(null, 'Aktif sekmede YouTube açık değil');
            return;
          }
          renderStats(response.stats);
        }
      );
    });
  }

  let feedbackTimer = null;
  function showFeedback(message, isError) {
    els.quickFeedback.textContent = message;
    els.quickFeedback.classList.toggle('error', Boolean(isError));
    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      els.quickFeedback.textContent = '';
    }, 2400);
  }

  function parseMinInput(val) {
    if (val === '' || val === null || val === undefined) return null;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 60) : null;
  }

  function bindEvents() {
    els.themeToggle.addEventListener('click', async () => {
      const order = ['system', 'light', 'dark'];
      const nextIdx = (order.indexOf(state.theme || 'system') + 1) % order.length;
      state.theme = order[nextIdx];
      await persistAndRender();
    });

    els.masterToggle.addEventListener('change', async () => {
      state.enabled = els.masterToggle.checked;
      await persistAndRender();
    });

    els.profileSelect.addEventListener('change', async () => {
      state.activeProfileId = els.profileSelect.value;
      await persistAndRender();
    });

    els.surfaceHome.addEventListener('click', async () => {
      const p = getActiveProfile();
      p.surfaces.home = !p.surfaces.home;
      await persistAndRender();
    });

    els.surfaceWatch.addEventListener('click', async () => {
      const p = getActiveProfile();
      p.surfaces.watch = !p.surfaces.watch;
      await persistAndRender();
    });

    els.modeHide.addEventListener('click', async () => {
      getActiveProfile().displayMode = 'hide';
      await persistAndRender();
    });

    els.modeBlur.addEventListener('click', async () => {
      getActiveProfile().displayMode = 'blur';
      await persistAndRender();
    });

    els.ctModeBtns.forEach((btn) => {
      btn.addEventListener('click', async () => {
        getActiveProfile().contentTypes.mode = btn.getAttribute('data-ct-mode');
        await persistAndRender();
      });
    });

    els.ctButtons.forEach((btn) => {
      btn.addEventListener('click', async () => {
        const key = btn.getAttribute('data-ct');
        const p = getActiveProfile();
        p.contentTypes[key] = !p.contentTypes[key];
        await persistAndRender();
      });
    });

    els.durModeBtns.forEach((btn) => {
      btn.addEventListener('click', async () => {
        getActiveProfile().metrics.durationMode = btn.getAttribute('data-dur-mode');
        await persistAndRender();
      });
    });

    els.quickMinDur.addEventListener('change', async () => {
      getActiveProfile().metrics.minDurationSec = parseMinInput(els.quickMinDur.value);
      await persistAndRender();
    });

    els.quickMaxDur.addEventListener('change', async () => {
      getActiveProfile().metrics.maxDurationSec = parseMinInput(els.quickMaxDur.value);
      await persistAndRender();
    });

    els.durPresetBtns.forEach((btn) => {
      btn.addEventListener('click', async () => {
        const type = btn.getAttribute('data-dur-preset');
        const m = getActiveProfile().metrics;
        if (type === '45+') {
          m.minDurationSec = 45 * 60;
          m.maxDurationSec = null;
        } else if (type === '50-') {
          m.minDurationSec = null;
          m.maxDurationSec = 50 * 60;
        } else if (type === '20-') {
          m.minDurationSec = null;
          m.maxDurationSec = 20 * 60;
        } else {
          m.minDurationSec = null;
          m.maxDurationSec = null;
        }
        await persistAndRender();
      });
    });

    els.catModeBtns.forEach((btn) => {
      btn.addEventListener('click', async () => {
        getActiveProfile().categories.mode = btn.getAttribute('data-cat-mode');
        await persistAndRender();
      });
    });

    els.quickForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = (els.quickInput.value || '').trim();
      if (!raw) {
        showFeedback('Lütfen bir kelime girin.', true);
        return;
      }
      const p = getActiveProfile();
      const exists = p.keywords.blacklist.some(
        (r) => !r.isRegex && r.pattern.toLocaleLowerCase('tr-TR') === raw.toLocaleLowerCase('tr-TR')
      );
      if (exists) {
        showFeedback('Bu kelime zaten kara listede.', true);
        return;
      }
      p.keywords.blacklist.unshift(defaults.createKeywordRule(raw, false, true));
      els.quickInput.value = '';
      await persistAndRender();
      showFeedback(`"${raw}" kara listeye eklendi.`, false);
    });

    els.rescanBtn.addEventListener('click', () => {
      fetchActiveTabStats(true);
    });

    els.openOptionsBtn.addEventListener('click', () => {
      if (chrome.runtime && chrome.runtime.openOptionsPage) {
        chrome.runtime.openOptionsPage();
      }
    });
  }

  async function init() {
    state = await storage.loadState();
    render();
    bindEvents();
    fetchActiveTabStats(false);
  }

  init();
})();
