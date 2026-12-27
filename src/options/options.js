(function () {
  'use strict';

  const { categories, defaults, parsers, engine, storage } = globalThis.YTFilter;

  let state = null;
  let selectedProfileId = null;
  let toastTimer = null;

  const $ = (id) => document.getElementById(id);

  function getSelectedProfile() {
    if (!state) return null;
    return (
      state.profiles.find((p) => p.id === selectedProfileId) ||
      storage.getActiveProfile(state)
    );
  }

  function applyTheme(theme) {
    const t = storage.sanitizeTheme(theme);
    document.documentElement.setAttribute('data-theme', t);
    document.querySelectorAll('.theme-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-theme-choice') === t);
    });
  }

  function showToast(msg, isError) {
    const el = $('save-toast');
    el.textContent = msg;
    el.classList.toggle('error', Boolean(isError));
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, 2600);
  }

  async function persist(toastMessage) {
    state = await storage.saveState(state);
    renderAll();
    showToast(toastMessage || 'Kaydedildi', false);
  }

  function renderBlWlSeg(containerId, currentMode) {
    const container = $(containerId);
    if (!container) return;
    container.querySelectorAll('.bl-wl-btn').forEach((btn) => {
      const m = btn.getAttribute('data-mode');
      btn.classList.remove('active-bl', 'active-wl');
      if (m === currentMode) {
        btn.classList.add(m === 'whitelist' ? 'active-wl' : 'active-bl');
      }
    });
  }

  function renderSidebar() {
    applyTheme(state.theme);

    $('global-enabled').checked = state.enabled;
    const statusText = $('global-status-text');
    statusText.textContent = state.enabled ? 'Aktif' : 'Duraklatıldı';
    statusText.classList.toggle('paused', !state.enabled);

    const list = $('profile-list');
    list.innerHTML = '';

    state.profiles.forEach((p) => {
      const li = document.createElement('li');
      li.className = 'profile-item' + (p.id === selectedProfileId ? ' selected' : '');
      li.addEventListener('click', () => {
        selectedProfileId = p.id;
        renderAll();
      });

      const nameSpan = document.createElement('span');
      nameSpan.className = 'profile-item-name';
      nameSpan.textContent = p.name;
      li.appendChild(nameSpan);

      if (p.id === state.activeProfileId) {
        const dot = document.createElement('span');
        dot.className = 'profile-dot';
        dot.textContent = 'Aktif';
        li.appendChild(dot);
      }

      list.appendChild(li);
    });

    $('delete-profile-btn').disabled = state.profiles.length <= 1;
  }

  function renderTopbar(profile) {
    $('editing-profile-name').textContent = profile.name;
    $('editing-profile-desc').textContent = profile.description || '';
    const isActive = profile.id === state.activeProfileId;
    $('active-badge').hidden = !isActive;
    $('activate-profile-btn').hidden = isActive;
  }

  function renderGeneral(profile) {
    $('opt-surface-home').checked = Boolean(profile.surfaces.home);
    $('opt-surface-watch').checked = Boolean(profile.surfaces.watch);

    document.querySelectorAll('input[name="display-mode"]').forEach((r) => {
      r.checked = r.value === profile.displayMode;
    });

    $('opt-blur-reason').checked = profile.blurSettings.showReason !== false;
    $('opt-blur-reveal').checked = profile.blurSettings.allowReveal !== false;
    $('blur-options-box').classList.toggle('disabled', profile.displayMode !== 'blur');
  }

  function renderRuleList(listEl, countEl, rules, listKey) {
    countEl.textContent = String(rules.length);
    listEl.innerHTML = '';

    if (rules.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'rule-empty';
      empty.textContent = 'Henüz kural eklenmedi.';
      listEl.appendChild(empty);
      return;
    }

    rules.forEach((rule) => {
      const li = document.createElement('li');
      li.className = 'rule-item' + (rule.enabled === false ? ' disabled' : '');

      const left = document.createElement('div');
      left.className = 'rule-left';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = rule.enabled !== false;
      cb.title = 'Kuralı aktif/pasif yap';
      cb.addEventListener('change', async () => {
        rule.enabled = cb.checked;
        await persist('Kural güncellendi');
      });

      const typeBadge = document.createElement('span');
      typeBadge.className = 'rule-type' + (rule.isRegex ? ' regex' : '');
      typeBadge.textContent = rule.isRegex ? 'REGEX' : 'METİN';

      const text = document.createElement('span');
      text.className = 'rule-pattern';
      text.textContent = rule.pattern;
      text.title = rule.pattern;

      left.appendChild(cb);
      left.appendChild(typeBadge);
      left.appendChild(text);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'rule-del';
      delBtn.textContent = '×';
      delBtn.title = 'Kuralı sil';
      delBtn.addEventListener('click', async () => {
        const profile = getSelectedProfile();
        profile.keywords[listKey] = profile.keywords[listKey].filter((r) => r.id !== rule.id);
        await persist('Kural silindi');
      });

      li.appendChild(left);
      li.appendChild(delBtn);
      listEl.appendChild(li);
    });
  }

  function renderKeywords(profile) {
    renderRuleList($('blacklist-items'), $('blacklist-count'), profile.keywords.blacklist, 'blacklist');
    renderRuleList($('whitelist-items'), $('whitelist-count'), profile.keywords.whitelist, 'whitelist');

    document.querySelectorAll('input[name="whitelist-mode"]').forEach((r) => {
      r.checked = r.value === profile.keywords.whitelistMode;
    });

    runSandboxTest();
  }

  function renderCategories(profile) {
    const mode = profile.categories.mode || 'blacklist';
    renderBlWlSeg('opt-cat-mode', mode);

    const grid = $('category-grid');
    grid.innerHTML = '';
    const selectedSet = new Set(profile.categories.selected || []);

    categories.BUILTIN_CATEGORIES.forEach((cat) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cat-card';
      const isSelected = selectedSet.has(cat.id);
      if (isSelected) {
        btn.classList.add(mode === 'whitelist' ? 'selected-wl' : 'selected-bl');
      }

      const head = document.createElement('div');
      head.className = 'cat-card-head';

      const title = document.createElement('span');
      title.className = 'cat-card-title';
      title.textContent = cat.name;
      head.appendChild(title);

      if (isSelected) {
        const badge = document.createElement('span');
        badge.className = 'cat-card-badge';
        badge.textContent = mode === 'whitelist' ? 'İZİN' : 'ENGEL';
        head.appendChild(badge);
      }

      const sample = document.createElement('span');
      sample.className = 'cat-card-sample';
      sample.textContent = cat.keywords.slice(0, 5).join(', ') + '...';

      btn.appendChild(head);
      btn.appendChild(sample);

      btn.addEventListener('click', async () => {
        const p = getSelectedProfile();
        const set = new Set(p.categories.selected || []);
        if (set.has(cat.id)) set.delete(cat.id);
        else set.add(cat.id);
        p.categories.selected = Array.from(set);
        await persist('Kategori güncellendi');
      });

      grid.appendChild(btn);
    });
  }

  function describeRangeSummary(minVal, maxVal, mode, unitLabel, formatFn) {
    const hasMin = minVal !== null && minVal !== undefined;
    const hasMax = maxVal !== null && maxVal !== undefined;
    if (!hasMin && !hasMax) {
      return { text: `Aktif ${unitLabel.toLowerCase()} filtresi yok.`, cls: '' };
    }
    const isBl = mode === 'blacklist';
    const cls = isBl ? 'bl' : 'wl';
    if (hasMin && hasMax) {
      return {
        cls,
        text: isBl
          ? `Aktif kural (Kara Liste): ${unitLabel} ${formatFn(minVal)} – ${formatFn(maxVal)} arasındaki videolar engellenir.`
          : `Aktif kural (Beyaz Liste): Yalnızca ${unitLabel.toLowerCase()} ${formatFn(minVal)} – ${formatFn(maxVal)} arasındaki videolar gösterilir.`
      };
    }
    if (hasMin) {
      return {
        cls,
        text: isBl
          ? `Aktif kural (Kara Liste): ${unitLabel} ${formatFn(minVal)} ve üzeri videolar engellenir.`
          : `Aktif kural (Beyaz Liste): Yalnızca ${unitLabel.toLowerCase()} ${formatFn(minVal)} ve üzeri videolar gösterilir.`
      };
    }
    return {
      cls,
      text: isBl
        ? `Aktif kural (Kara Liste): ${unitLabel} ${formatFn(maxVal)} ve altı videolar engellenir.`
        : `Aktif kural (Beyaz Liste): Yalnızca ${unitLabel.toLowerCase()} ${formatFn(maxVal)} ve altı videolar gösterilir.`
    };
  }

  function renderMetrics(profile) {
    const m = profile.metrics;
    renderBlWlSeg('opt-dur-mode', m.durationMode || 'whitelist');
    renderBlWlSeg('opt-views-mode', m.viewsMode || 'whitelist');
    renderBlWlSeg('opt-age-mode', m.ageMode || 'whitelist');

    $('opt-min-duration').value = m.minDurationSec !== null ? String(m.minDurationSec / 60) : '';
    $('opt-max-duration').value = m.maxDurationSec !== null ? String(m.maxDurationSec / 60) : '';
    $('opt-min-views').value = m.minViews !== null ? String(m.minViews) : '';
    $('opt-max-views').value = m.maxViews !== null ? String(m.maxViews) : '';
    $('opt-min-age').value = m.minAgeDays !== null ? String(m.minAgeDays) : '';
    $('opt-max-age').value = m.maxAgeDays !== null ? String(m.maxAgeDays) : '';

    const durS = describeRangeSummary(m.minDurationSec, m.maxDurationSec, m.durationMode, 'Süre', parsers.formatDurationShort);
    $('summary-duration').textContent = durS.text;
    $('summary-duration').className = 'rule-summary ' + durS.cls;

    const viewsS = describeRangeSummary(m.minViews, m.maxViews, m.viewsMode, 'İzlenme', parsers.formatViewsShort);
    $('summary-views').textContent = viewsS.text;
    $('summary-views').className = 'rule-summary ' + viewsS.cls;

    const ageS = describeRangeSummary(m.minAgeDays, m.maxAgeDays, m.ageMode, 'Yayın yaşı', (d) => `${d} gün`);
    $('summary-age').textContent = ageS.text;
    $('summary-age').className = 'rule-summary ' + ageS.cls;
  }

  function renderContentTypes(profile) {
    const ct = profile.contentTypes;
    renderBlWlSeg('opt-ct-mode', ct.mode || 'blacklist');

    $('opt-ct-shorts').checked = Boolean(ct.hideShorts);
    $('opt-ct-live').checked = Boolean(ct.hideLive);
    $('opt-ct-replays').checked = Boolean(ct.hideLiveReplays);
    $('opt-ct-upcoming').checked = Boolean(ct.hideUpcoming);
    $('opt-ct-mix').checked = Boolean(ct.hideMix);
    $('opt-ct-members').checked = Boolean(ct.hideMembersOnly);
    $('opt-ct-watched').checked = Boolean(ct.hideWatched);
    $('opt-watched-pct').value = String(ct.watchedMinPercent);
    $('watched-pct-label').textContent = `%${ct.watchedMinPercent}`;
    $('watched-threshold-row').classList.toggle('disabled', !ct.hideWatched);
  }

  function renderAll() {
    const profile = getSelectedProfile();
    if (!profile) return;
    selectedProfileId = profile.id;
    renderSidebar();
    renderTopbar(profile);
    renderGeneral(profile);
    renderKeywords(profile);
    renderCategories(profile);
    renderMetrics(profile);
    renderContentTypes(profile);
  }

  function runSandboxTest() {
    const profile = getSelectedProfile();
    if (!profile) return;

    const title = ($('test-title').value || '').trim();
    const channelName = ($('test-channel').value || '').trim();
    const durRaw = ($('test-duration').value || '').trim();
    const viewsRaw = ($('test-views').value || '').trim();
    const ageRaw = ($('test-age').value || '').trim();

    let views = parsers.parseViewCount(viewsRaw);
    if (views === null && /^\d+$/.test(viewsRaw)) {
      views = parseInt(viewsRaw, 10);
    }

    let ageDays = parsers.parsePublishAgeDays(ageRaw);
    if (ageDays === null && /^\d+(?:\.\d+)?$/.test(ageRaw)) {
      ageDays = parseFloat(ageRaw);
    }

    const isReplayFromText = parsers.isLiveReplayText(ageRaw);

    const meta = {
      title,
      channelName,
      durationSec: parsers.parseDuration(durRaw),
      views,
      ageDays,
      isShorts: $('test-shorts').checked,
      isLive: $('test-live').checked,
      isLiveReplay: $('test-replay').checked || isReplayFromText,
      isUpcoming: false,
      isMix: $('test-mix').checked,
      isWatched: $('test-watched').checked,
      watchedPercent: $('test-watched').checked ? 80 : 0,
      isMembersOnly: $('test-members').checked
    };

    const detected = categories.detectCategories(meta, parsers.textIncludes);
    meta.detectedCategories = detected;
    $('test-detected-cats').textContent =
      detected.length > 0
        ? 'Algılanan kategoriler: ' + detected.map(categories.getCategoryName).join(', ')
        : 'Algılanan kategori: —';

    const out = $('test-result');
    const result = engine.evaluateVideo(meta, profile, { enabled: true, surface: 'home' });
    out.className = 'test-result ' + result.action;

    if (result.action === 'allow') {
      out.textContent = '✓ İzin Verildi — Bu video mevcut profil kurallarıyla gösterilir.';
    } else if (result.action === 'blur') {
      out.textContent = `◐ Bulanıklaştırılacak — Sebep: ${result.reason}`;
    } else {
      out.textContent = `✕ Gizlenecek — Sebep: ${result.reason}`;
    }
  }

  function setupRuleForm(listKey, formId, inputId, regexId, validationId) {
    const form = $(formId);
    const input = $(inputId);
    const regexCb = $(regexId);
    const validation = $(validationId);

    function validateInputLive() {
      const val = (input.value || '').trim();
      if (!val || !regexCb.checked) {
        validation.textContent = '';
        return true;
      }
      const check = engine.validateRegex(val);
      validation.textContent = check.valid ? '' : `Geçersiz Regex: ${check.error}`;
      return check.valid;
    }

    input.addEventListener('input', validateInputLive);
    regexCb.addEventListener('change', validateInputLive);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = (input.value || '').trim();
      const isRegex = regexCb.checked;

      if (!raw) {
        validation.textContent = 'Lütfen bir desen veya kelime girin.';
        return;
      }

      if (isRegex && !validateInputLive()) {
        return;
      }

      const profile = getSelectedProfile();
      const list = profile.keywords[listKey];
      const dup = list.some(
        (r) =>
          r.isRegex === isRegex &&
          r.pattern.toLocaleLowerCase('tr-TR') === raw.toLocaleLowerCase('tr-TR')
      );
      if (dup) {
        validation.textContent = 'Bu kural zaten listede mevcut.';
        return;
      }

      list.unshift(defaults.createKeywordRule(raw, isRegex, true));
      input.value = '';
      validation.textContent = '';
      await persist('Kural eklendi');
    });
  }

  function bindBlWlSeg(containerId, onSelect) {
    const container = $(containerId);
    if (!container) return;
    container.querySelectorAll('.bl-wl-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        onSelect(btn.getAttribute('data-mode'));
        await persist('Filtre yönü güncellendi');
      });
    });
  }

  function bindEvents() {
    // Tabs
    document.querySelectorAll('.tab').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        const target = tabBtn.getAttribute('data-tab');
        document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        tabBtn.classList.add('active');
        $('tab-' + target).classList.add('active');
      });
    });

    // Theme buttons
    document.querySelectorAll('.theme-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        state.theme = btn.getAttribute('data-theme-choice');
        await persist('Tema güncellendi');
      });
    });

    // Global toggle
    $('global-enabled').addEventListener('change', async () => {
      state.enabled = $('global-enabled').checked;
      await persist(state.enabled ? 'Eklenti etkinleştirildi' : 'Eklenti duraklatıldı');
    });

    // Profile management
    $('add-profile-btn').addEventListener('click', async () => {
      const name = window.prompt('Yeni profil adı:', `Profil ${state.profiles.length + 1}`);
      if (!name || !name.trim()) return;
      const created = defaults.createProfile({ name: name.trim() });
      state.profiles.push(created);
      selectedProfileId = created.id;
      await persist(`"${created.name}" oluşturuldu`);
    });

    $('duplicate-profile-btn').addEventListener('click', async () => {
      const current = getSelectedProfile();
      if (!current) return;
      const copy = defaults.createProfile(
        JSON.parse(JSON.stringify({ ...current, id: undefined, name: `${current.name} (Kopya)` }))
      );
      state.profiles.push(copy);
      selectedProfileId = copy.id;
      await persist(`"${copy.name}" oluşturuldu`);
    });

    $('rename-profile-btn').addEventListener('click', async () => {
      const current = getSelectedProfile();
      if (!current) return;
      const nextName = window.prompt('Yeni profil adı:', current.name);
      if (!nextName || !nextName.trim()) return;
      current.name = nextName.trim();
      await persist('Profil adı güncellendi');
    });

    $('delete-profile-btn').addEventListener('click', async () => {
      if (state.profiles.length <= 1) return;
      const current = getSelectedProfile();
      if (!current) return;
      if (!window.confirm(`"${current.name}" profilini silmek istediğinize emin misiniz?`)) return;
      state.profiles = state.profiles.filter((p) => p.id !== current.id);
      if (state.activeProfileId === current.id) {
        state.activeProfileId = state.profiles[0].id;
      }
      selectedProfileId = state.profiles[0].id;
      await persist('Profil silindi');
    });

    $('restore-builtins-btn').addEventListener('click', async () => {
      const before = state.profiles.length;
      state.profiles = storage.mergeMissingBuiltinProfiles(state.profiles);
      const added = state.profiles.length - before;
      if (added === 0) {
        showToast('Tüm hazır profiller zaten mevcut', false);
      } else {
        await persist(`${added} hazır profil eklendi`);
      }
    });

    $('activate-profile-btn').addEventListener('click', async () => {
      const current = getSelectedProfile();
      if (!current) return;
      state.activeProfileId = current.id;
      await persist(`"${current.name}" aktif profil yapıldı`);
    });

    // JSON Export / Import
    $('export-json-btn').addEventListener('click', () => {
      const jsonStr = storage.exportConfig(state);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `youtube-filtre-ayarlar-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('JSON dosyası indirildi', false);
    });

    $('import-json-btn').addEventListener('click', () => {
      $('import-file-input').value = '';
      $('import-file-input').click();
    });

    $('import-file-input').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const modeEl = document.querySelector('input[name="import-mode"]:checked');
        const mode = modeEl ? modeEl.value : 'merge';
        const res = storage.validateAndImportConfig(text, state, mode);
        if (!res.ok) {
          showToast(res.error, true);
          return;
        }
        state = res.state;
        selectedProfileId = state.activeProfileId;
        await persist(`${res.importedCount} profil içe aktarıldı`);
      } catch (err) {
        showToast('Dosya okunamadı: ' + err.message, true);
      }
    });

    // General & Display
    $('opt-surface-home').addEventListener('change', async () => {
      getSelectedProfile().surfaces.home = $('opt-surface-home').checked;
      await persist();
    });

    $('opt-surface-watch').addEventListener('change', async () => {
      getSelectedProfile().surfaces.watch = $('opt-surface-watch').checked;
      await persist();
    });

    document.querySelectorAll('input[name="display-mode"]').forEach((r) => {
      r.addEventListener('change', async () => {
        if (r.checked) {
          getSelectedProfile().displayMode = r.value;
          await persist();
        }
      });
    });

    $('opt-blur-reason').addEventListener('change', async () => {
      getSelectedProfile().blurSettings.showReason = $('opt-blur-reason').checked;
      await persist();
    });

    $('opt-blur-reveal').addEventListener('change', async () => {
      getSelectedProfile().blurSettings.allowReveal = $('opt-blur-reveal').checked;
      await persist();
    });

    // Keywords & Regex
    setupRuleForm('blacklist', 'blacklist-form', 'blacklist-input', 'blacklist-regex', 'blacklist-validation');
    setupRuleForm('whitelist', 'whitelist-form', 'whitelist-input', 'whitelist-regex', 'whitelist-validation');

    document.querySelectorAll('input[name="whitelist-mode"]').forEach((r) => {
      r.addEventListener('change', async () => {
        if (r.checked) {
          getSelectedProfile().keywords.whitelistMode = r.value;
          await persist();
        }
      });
    });

    // Sandbox live inputs
    [
      'test-title',
      'test-channel',
      'test-duration',
      'test-views',
      'test-age',
      'test-shorts',
      'test-live',
      'test-replay',
      'test-mix',
      'test-watched',
      'test-members'
    ].forEach((id) => {
      $(id).addEventListener('input', runSandboxTest);
      $(id).addEventListener('change', runSandboxTest);
    });

    // Categories
    bindBlWlSeg('opt-cat-mode', (mode) => {
      getSelectedProfile().categories.mode = mode;
    });

    $('clear-categories-btn').addEventListener('click', async () => {
      getSelectedProfile().categories.selected = [];
      await persist('Kategori seçimi temizlendi');
    });

    // Metrics Blacklist / Whitelist toggles
    bindBlWlSeg('opt-dur-mode', (mode) => {
      getSelectedProfile().metrics.durationMode = mode;
    });
    bindBlWlSeg('opt-views-mode', (mode) => {
      getSelectedProfile().metrics.viewsMode = mode;
    });
    bindBlWlSeg('opt-age-mode', (mode) => {
      getSelectedProfile().metrics.ageMode = mode;
    });

    function parseMinInput(val) {
      if (val === '' || val === null || val === undefined) return null;
      const n = Number(val);
      return Number.isFinite(n) && n >= 0 ? Math.round(n * 60) : null;
    }

    function parseNumInput(val) {
      if (val === '' || val === null || val === undefined) return null;
      const n = Number(val);
      return Number.isFinite(n) && n >= 0 ? n : null;
    }

    $('opt-min-duration').addEventListener('change', async () => {
      getSelectedProfile().metrics.minDurationSec = parseMinInput($('opt-min-duration').value);
      await persist();
    });

    $('opt-max-duration').addEventListener('change', async () => {
      getSelectedProfile().metrics.maxDurationSec = parseMinInput($('opt-max-duration').value);
      await persist();
    });

    $('opt-min-views').addEventListener('change', async () => {
      getSelectedProfile().metrics.minViews = parseNumInput($('opt-min-views').value);
      await persist();
    });

    $('opt-max-views').addEventListener('change', async () => {
      getSelectedProfile().metrics.maxViews = parseNumInput($('opt-max-views').value);
      await persist();
    });

    $('opt-min-age').addEventListener('change', async () => {
      getSelectedProfile().metrics.minAgeDays = parseNumInput($('opt-min-age').value);
      await persist();
    });

    $('opt-max-age').addEventListener('change', async () => {
      getSelectedProfile().metrics.maxAgeDays = parseNumInput($('opt-max-age').value);
      await persist();
    });

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const type = btn.getAttribute('data-preset');
        const minAttr = btn.getAttribute('data-min');
        const maxAttr = btn.getAttribute('data-max');
        const m = getSelectedProfile().metrics;

        if (type === 'dur') {
          m.minDurationSec = minAttr ? Number(minAttr) * 60 : null;
          m.maxDurationSec = maxAttr ? Number(maxAttr) * 60 : null;
        } else if (type === 'views') {
          m.minViews = minAttr ? Number(minAttr) : null;
          m.maxViews = maxAttr ? Number(maxAttr) : null;
        } else if (type === 'age') {
          m.minAgeDays = minAttr ? Number(minAttr) : null;
          m.maxAgeDays = maxAttr ? Number(maxAttr) : null;
        }
        await persist('Kısayol uygulandı');
      });
    });

    // Content Types
    bindBlWlSeg('opt-ct-mode', (mode) => {
      getSelectedProfile().contentTypes.mode = mode;
    });

    const ctMap = [
      ['opt-ct-shorts', 'hideShorts'],
      ['opt-ct-live', 'hideLive'],
      ['opt-ct-replays', 'hideLiveReplays'],
      ['opt-ct-upcoming', 'hideUpcoming'],
      ['opt-ct-mix', 'hideMix'],
      ['opt-ct-members', 'hideMembersOnly'],
      ['opt-ct-watched', 'hideWatched']
    ];

    ctMap.forEach(([id, key]) => {
      $(id).addEventListener('change', async () => {
        getSelectedProfile().contentTypes[key] = $(id).checked;
        await persist();
      });
    });

    $('opt-watched-pct').addEventListener('input', () => {
      $('watched-pct-label').textContent = `%${$('opt-watched-pct').value}`;
    });

    $('opt-watched-pct').addEventListener('change', async () => {
      getSelectedProfile().contentTypes.watchedMinPercent = Number($('opt-watched-pct').value);
      await persist();
    });

    // Live sync
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'local' && changes[storage.STORAGE_KEY]) {
          state = storage.sanitizeState(changes[storage.STORAGE_KEY].newValue);
          renderAll();
        }
      });
    }
  }

  async function init() {
    state = await storage.loadState();
    selectedProfileId = state.activeProfileId;
    renderAll();
    bindEvents();
  }

  init();
})();
