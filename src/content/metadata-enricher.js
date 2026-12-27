(function (root) {
  'use strict';

  const YTFilter = (root.YTFilter = root.YTFilter || {});

  const CACHE_STORAGE_KEY = 'ytf_meta_cache_v1';
  const MAX_CACHE_ENTRIES = 800;
  const NORMAL_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
  const LIVE_TTL_MS = 15 * 60 * 1000; // 15 min for currently live streams
  const MAX_CONCURRENCY = 4;

  const memoryCache = new Map();
  const inFlight = new Map();
  const queue = [];
  let activeCount = 0;
  let cacheLoaded = false;
  let persistTimer = null;
  let cachedInnertubeCfg = null;

  function extractVideoId(href) {
    if (!href) return null;
    const str = String(href);
    const watchMatch = str.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    if (watchMatch) return watchMatch[1];
    const shortsMatch = str.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
    if (shortsMatch) return shortsMatch[1];
    return null;
  }

  function parsePlayerResponse(data) {
    if (!data || typeof data !== 'object') return null;
    const vd = data.videoDetails || {};
    const mf = (data.microformat && data.microformat.playerMicroformatRenderer) || {};

    if (!vd.videoId && !mf.category && !mf.publishDate) {
      return null;
    }

    const lengthSecRaw = vd.lengthSeconds !== undefined ? Number(vd.lengthSeconds) : Number(mf.lengthSeconds);
    const lengthSeconds = Number.isFinite(lengthSecRaw) && lengthSecRaw > 0 ? lengthSecRaw : null;

    const viewCountRaw = vd.viewCount !== undefined ? Number(vd.viewCount) : Number(mf.viewCount);
    const viewCount = Number.isFinite(viewCountRaw) && viewCountRaw >= 0 ? viewCountRaw : null;

    const liveBroadcast = mf.liveBroadcastDetails || null;
    const isLiveNow = Boolean(vd.isLive || (liveBroadcast && liveBroadcast.isLiveNow));
    const isUpcoming = Boolean(vd.isUpcoming);
    const isLiveContent = Boolean(vd.isLiveContent || liveBroadcast);
    const isLiveReplay = Boolean(isLiveContent && !isLiveNow && !isUpcoming);

    let publishDateMs = null;
    const dateStr = mf.publishDate || mf.uploadDate || (liveBroadcast && liveBroadcast.startTimestamp);
    if (dateStr) {
      const parsedMs = Date.parse(dateStr);
      if (Number.isFinite(parsedMs)) {
        publishDateMs = parsedMs;
      }
    }

    const tags = Array.isArray(vd.keywords) ? vd.keywords.slice(0, 30) : [];
    const description = String(vd.shortDescription || (mf.description && mf.description.simpleText) || '').slice(0, 2500);

    return {
      videoId: vd.videoId || null,
      ytCategory: mf.category ? String(mf.category).trim() : null,
      lengthSeconds,
      viewCount,
      publishDateMs,
      isLiveNow,
      isUpcoming,
      isLiveContent,
      isLiveReplay,
      tags,
      description,
      cachedAt: Date.now()
    };
  }

  function extractJsonObjectAt(str, braceStart) {
    if (braceStart < 0 || str[braceStart] !== '{') return null;
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = braceStart; i < str.length; i++) {
      const ch = str[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          return str.slice(braceStart, i + 1);
        }
      }
    }
    return null;
  }

  function extractPlayerResponseFromHtml(html) {
    if (!html || typeof html !== 'string') return null;
    const marker = 'ytInitialPlayerResponse';
    let idx = html.indexOf(marker);
    while (idx !== -1) {
      const eq = html.indexOf('=', idx + marker.length);
      if (eq === -1) break;
      const braceStart = html.indexOf('{', eq + 1);
      if (braceStart !== -1 && braceStart - eq < 20) {
        const jsonText = extractJsonObjectAt(html, braceStart);
        if (jsonText) {
          try {
            const parsed = JSON.parse(jsonText);
            const res = parsePlayerResponse(parsed);
            if (res) return res;
          } catch (_) {
            // Try next occurrence if any
          }
        }
      }
      idx = html.indexOf(marker, idx + marker.length);
    }
    return null;
  }

  function readInnertubeConfigFromDocument(doc) {
    if (cachedInnertubeCfg) return cachedInnertubeCfg;
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d || !d.scripts) return null;

    let apiKey = null;
    let clientVersion = null;

    for (let i = 0; i < d.scripts.length; i++) {
      const txt = d.scripts[i].textContent;
      if (!txt || txt.indexOf('INNERTUBE_API_KEY') === -1) continue;
      const keyMatch = txt.match(/"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/);
      if (keyMatch) apiKey = keyMatch[1];
      const verMatch = txt.match(/"INNERTUBE_CLIENT_VERSION"\s*:\s*"([^"]+)"/);
      if (verMatch) clientVersion = verMatch[1];
      if (apiKey) break;
    }

    if (apiKey) {
      cachedInnertubeCfg = {
        apiKey,
        clientVersion: clientVersion || '2.20250101.00.00'
      };
    }
    return cachedInnertubeCfg;
  }

  async function fetchVideoMetadata(videoId, fetchImpl, docOverride) {
    const doFetch = fetchImpl || (typeof fetch !== 'undefined' ? fetch.bind(root) : null);
    if (!doFetch || !videoId) return null;

    // Tier 1: Fast, tiny JSON via YouTube same-origin player endpoint (credentials: 'omit' -> zero watch history impact)
    const cfg = readInnertubeConfigFromDocument(docOverride);
    if (cfg && cfg.apiKey) {
      try {
        const res = await doFetch(
          `https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(cfg.apiKey)}&prettyPrint=false`,
          {
            method: 'POST',
            credentials: 'omit',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              videoId,
              contentCheckOk: true,
              racyCheckOk: true,
              context: {
                client: {
                  clientName: 'WEB',
                  clientVersion: cfg.clientVersion,
                  hl: 'en',
                  gl: 'US'
                }
              }
            })
          }
        );
        if (res && res.ok) {
          const json = await res.json();
          const parsed = parsePlayerResponse(json);
          if (parsed) return parsed;
        }
      } catch (_) {
        // Fall through to Tier 2
      }
    }

    // Tier 2: Fallback via same-origin watch page HTML (credentials: 'omit')
    try {
      const res = await doFetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`, {
        method: 'GET',
        credentials: 'omit'
      });
      if (res && res.ok) {
        const html = await res.text();
        return extractPlayerResponseFromHtml(html);
      }
    } catch (_) {
      return null;
    }

    return null;
  }

  function isEntryFresh(entry) {
    if (!entry || !entry.cachedAt) return false;
    const ttl = entry.isLiveNow || entry.isUpcoming ? LIVE_TTL_MS : NORMAL_TTL_MS;
    return Date.now() - entry.cachedAt < ttl;
  }

  function getCached(videoId) {
    if (!videoId) return null;
    const entry = memoryCache.get(videoId);
    if (!entry) return null;
    if (!isEntryFresh(entry)) {
      memoryCache.delete(videoId);
      return null;
    }
    return entry;
  }

  function setCached(videoId, entry) {
    if (!videoId || !entry) return;
    memoryCache.set(videoId, entry);
    if (memoryCache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = memoryCache.keys().next().value;
      if (oldestKey) memoryCache.delete(oldestKey);
    }
    schedulePersistCache();
  }

  function schedulePersistCache() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    if (persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      const obj = {};
      memoryCache.forEach((val, key) => {
        if (isEntryFresh(val)) {
          // Strip long description text before persisting; keep compact podcast flag & signals
          obj[key] = {
            videoId: val.videoId,
            ytCategory: val.ytCategory,
            lengthSeconds: val.lengthSeconds,
            viewCount: val.viewCount,
            publishDateMs: val.publishDateMs,
            isLiveNow: val.isLiveNow,
            isUpcoming: val.isUpcoming,
            isLiveContent: val.isLiveContent,
            isLiveReplay: val.isLiveReplay,
            tags: (val.tags || []).slice(0, 15),
            description: (val.description || '').slice(0, 600),
            cachedAt: val.cachedAt
          };
        }
      });
      try {
        chrome.storage.local.set({ [CACHE_STORAGE_KEY]: obj }, () => {
          void chrome.runtime.lastError;
        });
      } catch (_) {}
    }, 1500);
  }

  function loadPersistentCache() {
    if (cacheLoaded) return Promise.resolve();
    cacheLoaded = true;
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get([CACHE_STORAGE_KEY], (res) => {
          const obj = res && res[CACHE_STORAGE_KEY];
          if (obj && typeof obj === 'object') {
            Object.keys(obj).forEach((k) => {
              if (isEntryFresh(obj[k])) {
                memoryCache.set(k, obj[k]);
              }
            });
          }
          resolve();
        });
      } catch (_) {
        resolve();
      }
    });
  }

  function needsEnrichment(meta, profile) {
    if (!meta || !profile || meta.isShelf || !meta.videoId) return false;
    if (meta.deepEnriched) return false;

    const catActive = profile.categories && Array.isArray(profile.categories.selected) && profile.categories.selected.length > 0;
    if (catActive) return true;

    const ct = profile.contentTypes || {};
    if (ct.hideLiveReplays && !meta.isLive && !meta.isLiveReplay) return true;

    const m = profile.metrics || {};
    if ((m.minDurationSec != null || m.maxDurationSec != null) && meta.durationSec === null) return true;
    if ((m.minViews != null || m.maxViews != null) && meta.views === null) return true;
    if ((m.minAgeDays != null || m.maxAgeDays != null) && meta.ageDays === null) return true;

    return false;
  }

  function mergeDeepIntoMeta(meta, deep, categoriesMod, textIncludesFn) {
    if (!deep) return meta;
    const merged = Object.assign({}, meta, {
      deepEnriched: true,
      ytCategory: deep.ytCategory || meta.ytCategory || null,
      tags: deep.tags || meta.tags || [],
      description: deep.description || meta.description || ''
    });

    if (merged.durationSec === null && deep.lengthSeconds !== null) {
      merged.durationSec = deep.lengthSeconds;
    }
    if (merged.views === null && deep.viewCount !== null) {
      merged.views = deep.viewCount;
    }
    if (merged.ageDays === null && deep.publishDateMs !== null) {
      merged.ageDays = Math.max(0, (Date.now() - deep.publishDateMs) / 86400000);
    }
    if (deep.isLiveNow) merged.isLive = true;
    if (deep.isUpcoming) merged.isUpcoming = true;
    if (deep.isLiveReplay) merged.isLiveReplay = true;

    if (categoriesMod && textIncludesFn) {
      merged.detectedCategories = categoriesMod.detectCategories(merged, textIncludesFn);
    }

    merged.fingerprint =
      meta.fingerprint +
      '|deep:' +
      (merged.ytCategory || '') +
      ':' +
      (merged.isLiveReplay ? 1 : 0) +
      ':' +
      (merged.detectedCategories || []).join(',');

    return merged;
  }

  function pumpQueue() {
    while (activeCount < MAX_CONCURRENCY && queue.length > 0) {
      const task = queue.shift();
      activeCount++;
      fetchVideoMetadata(task.videoId)
        .then((data) => {
          if (data) {
            setCached(task.videoId, data);
          } else {
            // Short negative cache (2 min) so failed IDs aren't retried endlessly
            memoryCache.set(task.videoId, {
              videoId: task.videoId,
              ytCategory: null,
              lengthSeconds: null,
              viewCount: null,
              publishDateMs: null,
              isLiveNow: false,
              isUpcoming: false,
              isLiveContent: false,
              isLiveReplay: false,
              tags: [],
              description: '',
              cachedAt: Date.now() - NORMAL_TTL_MS + 120000
            });
          }
          task.resolve(data);
        })
        .catch(() => task.resolve(null))
        .finally(() => {
          activeCount--;
          inFlight.delete(task.videoId);
          pumpQueue();
        });
    }
  }

  function requestEnrichment(videoId) {
    if (!videoId) return Promise.resolve(null);
    const cached = getCached(videoId);
    if (cached) return Promise.resolve(cached);
    if (inFlight.has(videoId)) return inFlight.get(videoId);

    const promise = new Promise((resolve) => {
      queue.push({ videoId, resolve });
      pumpQueue();
    });
    inFlight.set(videoId, promise);
    return promise;
  }

  function getPendingCount() {
    return activeCount + queue.length;
  }

  const exportsObj = {
    extractVideoId,
    parsePlayerResponse,
    extractPlayerResponseFromHtml,
    fetchVideoMetadata,
    loadPersistentCache,
    getCached,
    setCached,
    needsEnrichment,
    mergeDeepIntoMeta,
    requestEnrichment,
    getPendingCount
  };

  YTFilter.enricher = exportsObj;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
