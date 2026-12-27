(function (root) {
  'use strict';

  const YTFilter = (root.YTFilter = root.YTFilter || {});

  function normalizeTurkish(str) {
    return String(str || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/\u0307/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizeLatin(str) {
    return String(str || '')
      .replace(/\u0130/g, 'i')
      .toLowerCase()
      .replace(/\u0307/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function textIncludes(haystack, needle) {
    if (!haystack || !needle) return false;
    const hTr = normalizeTurkish(haystack);
    const nTr = normalizeTurkish(needle);
    if (nTr && hTr.includes(nTr)) return true;

    const hEn = normalizeLatin(haystack);
    const nEn = normalizeLatin(needle);
    if (nEn && hEn.includes(nEn)) return true;

    return false;
  }

  function parseDuration(text) {
    if (!text) return null;
    const cleaned = String(text)
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .trim();
    if (!cleaned) return null;

    if (/^(live|canl[ıi]|shorts?|premiere|i̇?lk gösterim|upcoming|yak[ıi]nda)$/i.test(cleaned)) {
      return null;
    }

    const match = cleaned.match(/^(\d+):(\d{1,2})(?::(\d{2}))?$/);
    if (!match) return null;

    if (match[3] !== undefined) {
      const hours = parseInt(match[1], 10);
      const mins = parseInt(match[2], 10);
      const secs = parseInt(match[3], 10);
      if (mins >= 60 || secs >= 60) return null;
      return hours * 3600 + mins * 60 + secs;
    }

    const mins = parseInt(match[1], 10);
    const secs = parseInt(match[2], 10);
    if (secs >= 60) return null;
    return mins * 60 + secs;
  }

  function parseDurationFromAria(text) {
    if (!text) return null;
    const s = normalizeTurkish(text);
    let total = 0;
    let found = false;

    const hourMatch = s.match(/(\d+)\s*(?:hours?|hrs?|saat|sa\.?)(?=\s|$|[.,])/);
    const minMatch = s.match(/(\d+)\s*(?:minutes?|mins?|dakika|dak\.?|dk\.?)(?=\s|$|[.,])/);
    const secMatch = s.match(/(\d+)\s*(?:seconds?|secs?|saniye|sn\.?)(?=\s|$|[.,])/);

    if (hourMatch) {
      total += parseInt(hourMatch[1], 10) * 3600;
      found = true;
    }
    if (minMatch) {
      total += parseInt(minMatch[1], 10) * 60;
      found = true;
    }
    if (secMatch) {
      total += parseInt(secMatch[1], 10);
      found = true;
    }

    return found ? total : null;
  }

  function parseScaledNumber(numToken, unitToken, isTurkishContext) {
    let value;
    if (unitToken) {
      const normalized = numToken.replace(/\s+/g, '');
      const hasComma = normalized.includes(',');
      const hasDot = normalized.includes('.');
      if (hasComma && hasDot) {
        const lastComma = normalized.lastIndexOf(',');
        const lastDot = normalized.lastIndexOf('.');
        if (lastComma > lastDot) {
          value = parseFloat(normalized.replace(/\./g, '').replace(',', '.'));
        } else {
          value = parseFloat(normalized.replace(/,/g, ''));
        }
      } else if (hasComma) {
        value = parseFloat(normalized.replace(',', '.'));
      } else {
        value = parseFloat(normalized);
      }
    } else {
      const digitsOnly = numToken.replace(/[.,\s]/g, '');
      value = parseInt(digitsOnly, 10);
    }

    if (!Number.isFinite(value)) return null;

    let multiplier = 1;
    switch (unitToken) {
      case 'k':
      case 'bin':
        multiplier = 1e3;
        break;
      case 'm':
      case 'mn':
      case 'milyon':
        multiplier = 1e6;
        break;
      case 'mr':
      case 'milyar':
        multiplier = 1e9;
        break;
      case 'b':
        multiplier = isTurkishContext ? 1e3 : 1e9;
        break;
      default:
        multiplier = 1;
    }

    return Math.round(value * multiplier);
  }

  function parseViewCount(text) {
    if (!text) return null;
    const raw = String(text)
      .replace(/[\u00A0\u202F\u200B-\u200D\uFEFF]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw) return null;

    const lowerTr = normalizeTurkish(raw);
    const lowerEn = normalizeLatin(raw);

    if (
      /(?:^|\s)no\s+views?(?:\s|$)/.test(lowerEn) ||
      /(?:^|\s)görüntüleme\s+yok(?:\s|$)/.test(lowerTr) ||
      /(?:^|\s)izlenme\s+yok(?:\s|$)/.test(lowerTr)
    ) {
      return 0;
    }

    // Support compact icon-prefixed view formats like "▷ 115" or "▷ 1,2 B"
    const playIconMatch = raw.match(/[▷▶]\s*(\d+(?:[.,]\d+)*)\s*(milyar|milyon|mn|mr|bin|k|m|b)?(?=\s|$|[.,])/i);
    if (playIconMatch) {
      const unitToken = (playIconMatch[2] || '').toLowerCase();
      const isTrGuess = unitToken === 'mn' || unitToken === 'mr' || unitToken === 'bin' || raw.includes(',');
      return parseScaledNumber(playIconMatch[1], unitToken, isTrGuess);
    }

    const isTurkishContext = /(?:görüntüleme|izlenme|izleyici|kişi\s+izliyor|izliyor)/i.test(lowerTr);
    const isEnglishContext = /(?:^|\s)(?:views?|watching)(?:\s|$)/i.test(lowerEn);

    if (!isTurkishContext && !isEnglishContext) {
      return null;
    }

    const match = raw.match(/(\d+(?:[.,\s]\d+)*)\s*(milyar|milyon|mn|mr|bin|k|m|b)?(?=\s+(?:görüntüleme|izlenme|izleyici|kişi|izliyor|views?|watching)(?:\s|$|[.,])|$)/i);
    if (!match) return null;

    return parseScaledNumber(match[1].trim(), (match[2] || '').toLowerCase(), isTurkishContext);
  }

  function parseCompactViewCount(text, preferTurkish) {
    if (!text) return null;
    const raw = String(text)
      .replace(/[\u00A0\u202F\u200B-\u200D\uFEFF]/g, ' ')
      .replace(/^[▷▶•·\s]+/, '')
      .replace(/[•·\s]+$/, '')
      .trim();
    if (!raw) return null;
    if (raw.includes(':')) return null;

    // Reject date/time strings immediately
    const lower = normalizeTurkish(raw);
    if (/(?:önce|ago|gün|hafta|ay|yıl|saat|dakika|saniye|dk\.?|sa\.?|sn\.?|hf\.?|days?|weeks?|months?|years?|hours?|mins?|secs?)/.test(lower)) {
      return null;
    }

    const match = raw.match(/^(\d+(?:[.,\s]\d+)*)\s*(milyar|milyon|mn|mr|bin|k|m|b)?$/i);
    if (!match) return null;

    const unitToken = (match[2] || '').toLowerCase();
    const isTr =
      unitToken === 'mn' ||
      unitToken === 'mr' ||
      unitToken === 'bin' ||
      unitToken === 'milyon' ||
      unitToken === 'milyar' ||
      (unitToken === 'b' && (preferTurkish !== false || raw.includes(',')));

    return parseScaledNumber(match[1].trim(), unitToken, isTr);
  }

  function parsePublishAgeDays(text) {
    if (!text) return null;
    const raw = String(text)
      .replace(/[\u00A0\u202F\u200B-\u200D\uFEFF]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw) return null;

    const lower = normalizeTurkish(raw);
    const hasAgoMarker = /(?:^|\s)ago(?:\s|$|[.,])/.test(lower) || /(?:^|\s)önce(?:\s|$|[.,])/.test(lower);
    if (!hasAgoMarker) return null;

    const match = lower.match(
      /(\d+)\s*(saniye|sn\.?|dakika|dak\.?|dk\.?|saat|sa\.?|gün|hafta|hf\.?|ay|yıl|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|wks?|months?|mos?|years?|yrs?)(?=\s|$|[.,])/
    );
    if (!match) return null;

    const amount = parseInt(match[1], 10);
    if (!Number.isFinite(amount) || amount < 0) return null;

    const unit = match[2].replace(/\.$/, '');
    if (unit === 'saniye' || unit === 'sn' || unit.startsWith('sec')) return amount / 86400;
    if (unit === 'dakika' || unit === 'dak' || unit === 'dk' || unit.startsWith('min')) return amount / 1440;
    if (unit === 'saat' || unit === 'sa' || unit.startsWith('hour') || unit.startsWith('hr')) return amount / 24;
    if (unit === 'gün' || unit.startsWith('day')) return amount;
    if (unit === 'hafta' || unit === 'hf' || unit.startsWith('week') || unit.startsWith('wk')) return amount * 7;
    if (unit === 'ay' || unit.startsWith('month') || unit.startsWith('mo')) return amount * 30;
    if (unit === 'yıl' || unit.startsWith('year') || unit.startsWith('yr')) return amount * 365;

    return null;
  }

  function isLiveReplayText(text) {
    if (!text) return false;
    const lowerTr = normalizeTurkish(text);
    const lowerEn = normalizeLatin(text);
    // English: "Streamed 2 days ago", "Streamed live on ..."
    if (/(?:^|[\s|])streamed(?=\s|$)/.test(lowerEn)) return true;
    // Turkish: "2 gün önce yayınlandı", "12 dk. önce yayınlandı", "yayın tekrarı"
    if (/(?:^|[\s|])önce\s+yayınlandı(?=$|[\s|.,])/.test(lowerTr)) return true;
    if (/canlı\s+yayın\s+tekrarı|yayın\s+tekrarı/.test(lowerTr)) return true;
    return false;
  }

  function formatDurationShort(sec) {
    if (sec === null || sec === undefined || !Number.isFinite(sec)) return '';
    const total = Math.max(0, Math.round(sec));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0 && m === 0) return `${h} sa`;
    if (h > 0) return `${h} sa ${m} dk`;
    if (m > 0 && s === 0) return `${m} dk`;
    if (m > 0) return `${m} dk ${s} sn`;
    return `${s} sn`;
  }

  function formatViewsShort(views) {
    if (views === null || views === undefined || !Number.isFinite(views)) return '';
    if (views >= 1e9) return `${(views / 1e9).toFixed(views % 1e9 === 0 ? 0 : 1).replace('.', ',')} Mr`;
    if (views >= 1e6) return `${(views / 1e6).toFixed(views % 1e6 === 0 ? 0 : 1).replace('.', ',')} Mn`;
    if (views >= 1e3) return `${(views / 1e3).toFixed(views % 1e3 === 0 ? 0 : 1).replace('.', ',')} B`;
    return String(Math.round(views));
  }

  const exportsObj = {
    normalizeTurkish,
    normalizeLatin,
    textIncludes,
    parseDuration,
    parseDurationFromAria,
    parseViewCount,
    parseCompactViewCount,
    parsePublishAgeDays,
    isLiveReplayText,
    formatDurationShort,
    formatViewsShort
  };

  YTFilter.parsers = exportsObj;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
