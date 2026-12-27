(function (root) {
  'use strict';

  const YTFilter = (root.YTFilter = root.YTFilter || {});
  const defaults =
    YTFilter.defaults ||
    (typeof require !== 'undefined' ? require('./defaults.js') : null);

  function sanitizeTheme(theme) {
    if (theme === 'light' || theme === 'dark' || theme === 'system') return theme;
    return 'system';
  }

  function sanitizeProfile(raw) {
    if (!raw || typeof raw !== 'object') {
      return defaults.createProfile({});
    }
    return defaults.createProfile(raw);
  }

  function mergeMissingBuiltinProfiles(profiles) {
    const existingIds = new Set(profiles.map((p) => p.id));
    const builtins = defaults.createBuiltinProfiles();
    const out = profiles.slice();
    for (let i = 0; i < builtins.length; i++) {
      if (!existingIds.has(builtins[i].id)) {
        out.push(builtins[i]);
        existingIds.add(builtins[i].id);
      }
    }
    return out;
  }

  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object') {
      return defaults.createDefaultState();
    }

    let profiles = [];
    if (Array.isArray(raw.profiles) && raw.profiles.length > 0) {
      const seenIds = new Set();
      profiles = raw.profiles
        .filter((p) => p && typeof p === 'object')
        .map((p) => {
          const clean = sanitizeProfile(p);
          if (seenIds.has(clean.id)) {
            clean.id = defaults.generateId('profile');
          }
          seenIds.add(clean.id);
          return clean;
        });
    }

    if (profiles.length === 0) {
      return defaults.createDefaultState();
    }

    // Automatic v1 -> v2 migration: add newly shipped built-in profiles without overwriting user's existing ones
    const prevVersion = Number(raw.schemaVersion) || 1;
    if (prevVersion < defaults.SCHEMA_VERSION) {
      profiles = mergeMissingBuiltinProfiles(profiles);
    }

    const activeExists = profiles.some((p) => p.id === raw.activeProfileId);
    return {
      schemaVersion: defaults.SCHEMA_VERSION,
      enabled: raw.enabled !== false,
      theme: sanitizeTheme(raw.theme),
      activeProfileId: activeExists ? raw.activeProfileId : profiles[0].id,
      profiles
    };
  }

  function getActiveProfile(state) {
    if (!state || !Array.isArray(state.profiles) || state.profiles.length === 0) {
      return defaults.createDefaultState().profiles[0];
    }
    return state.profiles.find((p) => p.id === state.activeProfileId) || state.profiles[0];
  }

  function getChromeStorageArea(storageOverride) {
    if (storageOverride) return storageOverride;
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return chrome.storage.local;
    }
    return null;
  }

  function loadState(storageOverride) {
    const area = getChromeStorageArea(storageOverride);
    if (!area) {
      return Promise.resolve(defaults.createDefaultState());
    }
    return new Promise((resolve) => {
      area.get([defaults.STORAGE_KEY], (result) => {
        const stored = result && result[defaults.STORAGE_KEY];
        resolve(sanitizeState(stored));
      });
    });
  }

  function saveState(state, storageOverride) {
    const clean = sanitizeState(state);
    const area = getChromeStorageArea(storageOverride);
    if (!area) {
      return Promise.resolve(clean);
    }
    return new Promise((resolve, reject) => {
      area.set({ [defaults.STORAGE_KEY]: clean }, () => {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(clean);
        }
      });
    });
  }

  function exportConfig(state) {
    const clean = sanitizeState(state);
    const payload = {
      app: 'youtube-kapsamli-filtre',
      exportedAt: new Date().toISOString(),
      schemaVersion: clean.schemaVersion,
      enabled: clean.enabled,
      theme: clean.theme,
      activeProfileId: clean.activeProfileId,
      profiles: clean.profiles
    };
    return JSON.stringify(payload, null, 2);
  }

  function validateAndImportConfig(rawJsonString, currentState, mode) {
    const importMode = mode === 'merge' ? 'merge' : 'replace';
    let parsed;
    try {
      parsed = typeof rawJsonString === 'string' ? JSON.parse(rawJsonString) : rawJsonString;
    } catch (err) {
      return {
        ok: false,
        error: 'Geçersiz JSON formatı: ' + (err && err.message ? err.message : 'Ayrıştırma hatası')
      };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'JSON kök yapısı geçerli bir nesne değil.' };
    }

    if (!Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
      return { ok: false, error: 'İçe aktarılacak geçerli bir "profiles" listesi bulunamadı.' };
    }

    const validRawProfiles = parsed.profiles.filter(
      (p) => p && typeof p === 'object' && typeof p.name === 'string' && p.name.trim().length > 0
    );

    if (validRawProfiles.length === 0) {
      return { ok: false, error: 'Profiller geçerli ad ("name") alanı içermiyor.' };
    }

    if (importMode === 'replace') {
      const nextState = sanitizeState({
        schemaVersion: defaults.SCHEMA_VERSION,
        enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
        theme: sanitizeTheme(parsed.theme),
        activeProfileId: parsed.activeProfileId,
        profiles: validRawProfiles
      });
      return { ok: true, state: nextState, importedCount: nextState.profiles.length };
    }

    const base = sanitizeState(currentState);
    const existingIds = new Set(base.profiles.map((p) => p.id));
    const existingNames = new Set(base.profiles.map((p) => p.name.toLowerCase()));

    const mergedProfiles = base.profiles.slice();
    let added = 0;

    for (let i = 0; i < validRawProfiles.length; i++) {
      const clean = sanitizeProfile(validRawProfiles[i]);
      if (existingIds.has(clean.id)) {
        clean.id = defaults.generateId('profile');
      }
      existingIds.add(clean.id);

      if (existingNames.has(clean.name.toLowerCase())) {
        let suffix = 2;
        let candidate = `${clean.name} (İçe Aktarıldı)`;
        while (existingNames.has(candidate.toLowerCase())) {
          candidate = `${clean.name} (İçe Aktarıldı ${suffix++})`;
        }
        clean.name = candidate;
      }
      existingNames.add(clean.name.toLowerCase());

      mergedProfiles.push(clean);
      added++;
    }

    const nextState = sanitizeState({
      schemaVersion: defaults.SCHEMA_VERSION,
      enabled: base.enabled,
      theme: base.theme,
      activeProfileId: base.activeProfileId,
      profiles: mergedProfiles
    });

    return { ok: true, state: nextState, importedCount: added };
  }

  const exportsObj = {
    STORAGE_KEY: defaults.STORAGE_KEY,
    sanitizeTheme,
    sanitizeProfile,
    sanitizeState,
    mergeMissingBuiltinProfiles,
    getActiveProfile,
    loadState,
    saveState,
    exportConfig,
    validateAndImportConfig
  };

  YTFilter.storage = exportsObj;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
