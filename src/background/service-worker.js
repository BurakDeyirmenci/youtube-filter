'use strict';

importScripts('../shared/defaults.js', '../shared/storage.js');

const { storage } = globalThis.YTFilter;

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await storage.loadState();
  await storage.saveState(existing);
});

function updateBadge(tabId, enabled, count) {
  if (tabId === undefined || tabId === null) return;

  if (!enabled) {
    chrome.action.setBadgeText({ tabId, text: 'OFF' });
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#6b7280' });
    return;
  }

  const num = Number(count) || 0;
  const text = num > 999 ? '999+' : num > 0 ? String(num) : '';
  chrome.action.setBadgeText({ tabId, text });
  if (text) {
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#e11d48' });
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'YTF_STATS_UPDATE') {
    const tabId = sender && sender.tab ? sender.tab.id : null;
    const count = msg.stats ? msg.stats.filteredTotal : 0;
    updateBadge(tabId, msg.enabled, count);
    sendResponse({ ok: true });
    return false;
  }
  return false;
});
