(function (root) {
  'use strict';

  const YTFilter = (root.YTFilter = root.YTFilter || {});

  const BUILTIN_CATEGORIES = [
    {
      id: 'gaming',
      name: 'Oyun',
      ytCategories: ['Gaming'],
      keywords: [
        'oyun', 'gaming', 'gamer', 'gameplay', 'walkthrough', 'playthrough',
        'let\'s play', 'lets play', 'speedrun', 'oynadık', 'oynuyoruz', 'bitirdim',
        'minecraft', 'valorant', 'cs2', 'csgo', 'league of legends', 'gta', 'fifa',
        'fc 25', 'fc 26', 'pubg', 'fortnite', 'elden ring', 'steam', 'playstation',
        'xbox', 'nintendo', 'mmorpg', 'esports', 'e-spor', 'simülasyon', 'modpack',
        'boss fight', 'soulslike', 'roguelike', 'fps oyunu', 'hayatta kalma oyunu'
      ]
    },
    {
      id: 'music',
      name: 'Müzik',
      ytCategories: ['Music'],
      keywords: [
        'müzik', 'music', 'official video', 'official audio', 'lyric video',
        'şarkı', 'albüm', 'konser', 'acoustic', 'akustik', 'remix', 'lofi', 'lo-fi',
        'soundtrack', 'klip', 'feat.', 'ft.', 'dj set', 'canlı performans',
        'vevo', 'rap', 'hip hop', 'enstrümantal', 'instrumental', 'cover'
      ]
    },
    {
      id: 'podcast',
      name: 'Podcast & Sohbet',
      ytCategories: ['Podcasts'],
      keywords: [
        'podcast', 'sohbet', 'röportaj', 'interview', 'talk show', 'muhabbet',
        'yayın kesiti', 'yayından kesit', 'konuk', 'tartışma', 'panel',
        'gündem değerlendirme', 'episode', 'bölüm #', 'kesitler', 'dinliyoruz'
      ]
    },
    {
      id: 'tech',
      name: 'Yazılım & Teknoloji',
      ytCategories: ['Science & Technology'],
      keywords: [
        'yazılım', 'programlama', 'kodlama', 'coding', 'programming', 'developer',
        'yazılımcı', 'javascript', 'typescript', 'python', 'rust', 'golang', 'react',
        'linux', 'docker', 'kubernetes', 'yapay zeka', 'llm', 'chatgpt', 'claude',
        'gemini', 'teknoloji', 'donanım', 'benchmark', 'iphone', 'android',
        'pc toplama', 'ekran kartı', 'rtx', 'siber güvenlik', 'system design',
        'algoritma', 'devops', 'veri tabanı', 'backend', 'frontend'
      ]
    },
    {
      id: 'education',
      name: 'Eğitim & Bilim',
      ytCategories: ['Education', 'Howto & Style'],
      keywords: [
        'ders', 'eğitim', 'tutorial', 'course', 'kurs', 'rehber', 'nasıl yapılır',
        'how to', 'bilim', 'science', 'fizik', 'matematik', 'tarih', 'belgesel',
        'documentary', 'felsefe', 'psikoloji', 'uzay', 'evrim', 'konu anlatımı',
        'yks', 'tyt', 'ayt', 'kpss', 'ingilizce öğren', 'lecture', 'akademi'
      ]
    },
    {
      id: 'news',
      name: 'Haber & Siyaset',
      ytCategories: ['News & Politics', 'Nonprofits & Activism'],
      keywords: [
        'haber', 'son dakika', 'breaking news', 'siyaset', 'politika', 'seçim',
        'meclis', 'gündem', 'canlı haber', 'bülten', 'gazeteci', 'açıklama',
        'politics', 'geopolitics', 'jeopolitik', 'dış politika', 'analiz haber'
      ]
    },
    {
      id: 'finance',
      name: 'Finans & Kripto',
      ytCategories: [],
      keywords: [
        'borsa', 'hisse', 'kripto', 'bitcoin', 'btc', 'ethereum', 'altcoin',
        'dolar', 'altın', 'yatırım', 'finans', 'ekonomi', 'trading', 'pasif gelir',
        'para kazanma', 'temettü', 'kaldıraç', 'forex', 'crypto', 'investing',
        'stock market', 'bist', 'faiz'
      ]
    },
    {
      id: 'sports',
      name: 'Spor',
      ytCategories: ['Sports'],
      keywords: [
        'futbol', 'maç özeti', 'süper lig', 'şampiyonlar ligi', 'champions league',
        'premier league', 'nba', 'basketbol', 'formula 1', 'f1', 'ufc', 'mma',
        'boks', 'tenis', 'voleybol', 'transfer', 'derbi', 'galatasaray',
        'fenerbahçe', 'beşiktaş', 'trabzonspor', 'highlights', 'fitness',
        'antrenman', 'workout', 'vücut geliştirme'
      ]
    },
    {
      id: 'entertainment',
      name: 'Eğlence & Komedi',
      ytCategories: ['Entertainment', 'Comedy'],
      keywords: [
        'komedi', 'skeç', 'stand up', 'stand-up', 'şaka', 'prank', 'challenge',
        'tepki', 'reaction', 'magazin', 'dedikodu', 'drama', 'troll', 'eğlence',
        'yarışma', 'kışkırtma', 'sosyal deney', 'tiktok', 'meme', 'komik',
        'güldür', 'çok güzel hareketler'
      ]
    },
    {
      id: 'cinema',
      name: 'Film, Dizi & Anime',
      ytCategories: ['Film & Animation', 'Movies', 'Shows'],
      keywords: [
        'film', 'dizi', 'fragman', 'trailer', 'anime', 'manga', 'sinema',
        'netflix', 'disney+', 'amazon prime', 'hbo', 'film inceleme', 'dizi inceleme',
        'sezon finali', 'ending explained', 'movie review', 'series review'
      ]
    },
    {
      id: 'vlog',
      name: 'Vlog, Gezi & Yemek',
      ytCategories: ['People & Blogs', 'Travel & Events', 'Pets & Animals', 'Autos & Vehicles'],
      keywords: [
        'vlog', 'gezi', 'seyahat', 'travel', 'yemek', 'tarif', 'recipe',
        'mukbang', 'sokak lezzetleri', 'restoran', 'tadım', 'kamp', 'camping',
        'alışveriş', 'haul', 'rutin', 'routine', 'bir günüm'
      ]
    },
    {
      id: 'kids',
      name: 'Çocuk & Çizgi Film',
      ytCategories: [],
      keywords: [
        'çizgi film', 'masal', 'çocuk şarkıları', 'ninni', 'oyuncak',
        'cartoon', 'nursery rhymes', 'peppa', 'cocomelon', 'kral şakir',
        'rafadan tayfa', 'niloya'
      ]
    }
  ];

  // Official YouTube category name (EN & TR variants) -> our category ID
  const YT_CATEGORY_MAP = {
    'gaming': 'gaming',
    'oyun': 'gaming',
    'music': 'music',
    'müzik': 'music',
    'podcasts': 'podcast',
    'podcast': 'podcast',
    'science & technology': 'tech',
    'bilim ve teknoloji': 'tech',
    'education': 'education',
    'eğitim': 'education',
    'howto & style': 'education',
    'nasıl yapılır ve stil': 'education',
    'news & politics': 'news',
    'haberler ve politika': 'news',
    'nonprofits & activism': 'news',
    'kâr amacı gütmeyen kuruluşlar ve aktivizm': 'news',
    'sports': 'sports',
    'spor': 'sports',
    'entertainment': 'entertainment',
    'eğlence': 'entertainment',
    'comedy': 'entertainment',
    'komedi': 'entertainment',
    'film & animation': 'cinema',
    'film ve animasyon': 'cinema',
    'movies': 'cinema',
    'shows': 'cinema',
    'people & blogs': 'vlog',
    'kişiler ve bloglar': 'vlog',
    'travel & events': 'vlog',
    'seyahat ve etkinlikler': 'vlog',
    'pets & animals': 'vlog',
    'evcil hayvanlar ve hayvanlar': 'vlog',
    'autos & vehicles': 'vlog',
    'otomobiller ve araçlar': 'vlog'
  };

  const PODCAST_DESC_REGEX =
    /(?:open\.spotify\.com\/show|podcasts\.apple\.com|podcasts\.google\.com|anchor\.fm\/|podcasters\.spotify\.com|spreaker\.com|buzzsprout\.com|simplecast\.com|libsyn\.com|\bpodcasts?\b)/i;

  const CATEGORY_MAP = {};
  BUILTIN_CATEGORIES.forEach((c) => {
    CATEGORY_MAP[c.id] = c;
  });

  function mapYouTubeCategory(ytCategory) {
    if (!ytCategory) return null;
    const key = String(ytCategory).trim().toLowerCase();
    return YT_CATEGORY_MAP[key] || null;
  }

  function hasPodcastSignal(meta) {
    if (!meta) return false;
    if (meta.isPodcast) return true;
    if (meta.description && PODCAST_DESC_REGEX.test(meta.description)) return true;
    return false;
  }

  function detectCategories(meta, textIncludesFn) {
    if (!meta) return [];
    const matchedSet = new Set();

    // 1. Authoritative YouTube official category (from deep metadata)
    const officialCatId = mapYouTubeCategory(meta.ytCategory);
    if (officialCatId) {
      matchedSet.add(officialCatId);
    }

    // 2. Authoritative podcast signals (description links, YouTube podcast badge)
    if (hasPodcastSignal(meta)) {
      matchedSet.add('podcast');
    }

    // 3. Mix -> music
    if (meta.isMix) {
      matchedSet.add('music');
    }

    // 4. Keyword matching against title + channelName + official tags
    const tagsJoined = Array.isArray(meta.tags) ? meta.tags.join(' ') : '';
    const combined = [meta.title || '', meta.channelName || '', tagsJoined].join(' ').trim();

    if (combined) {
      for (let i = 0; i < BUILTIN_CATEGORIES.length; i++) {
        const cat = BUILTIN_CATEGORIES[i];
        if (matchedSet.has(cat.id)) continue;
        for (let j = 0; j < cat.keywords.length; j++) {
          if (textIncludesFn(combined, cat.keywords[j])) {
            matchedSet.add(cat.id);
            break;
          }
        }
      }
    }

    return Array.from(matchedSet);
  }

  function getCategoryName(id) {
    return CATEGORY_MAP[id] ? CATEGORY_MAP[id].name : id;
  }

  const exportsObj = {
    BUILTIN_CATEGORIES,
    CATEGORY_MAP,
    YT_CATEGORY_MAP,
    mapYouTubeCategory,
    hasPodcastSignal,
    detectCategories,
    getCategoryName
  };

  YTFilter.categories = exportsObj;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
