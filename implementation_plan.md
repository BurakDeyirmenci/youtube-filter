# YouTube Kapsamlı Filtre Eklentisi — Uygulama Planı

## Amaç

YouTube **Ana Sayfa akışı (Home feed)** ve **video izleme sayfası yan önerilerinde (Up Next)** kapsamlı, yüksek performanslı ve kişiselleştirilebilir filtreleme sağlayan, sıfır derleme adımlı (**Saf Vanilla JS + Manifest V3**) bir Chrome eklentisi geliştirmek.

### Kapsam Özeti
- **Anahtar Kelime & Regex Filtresi:** Kara liste (engelle) ve Beyaz liste (istisna veya "sadece eşleşenleri göster / odak" modu); Türkçe harf uyumlu (`İ`/`i`, `I`/`ı`) eşleştirme ve canlı Regex doğrulama.
- **Metrik Filtreleri:** Video süresi (min/max dk), izlenme sayısı (min/max, Türkçe `B`/`Mn`/`Mr` ve İngilizce `K`/`M`/`B` uyumlu) ve yayın tarihi/yaşı (min/max gün).
- **İçerik Türü Gizleme:** Shorts (hem tekil kartlar hem Shorts rafları), Canlı Yayınlar, Yaklaşan/İlk Gösterim, Mix & Oynatma Listeleri, İzlenmiş Videolar (yapılandırılabilir izlenme yüzdesi eşiğiyle), Üyelere Özel içerikler.
- **Çoklu Filtre Profilleri & Yedekleme:** Sınırsız profil oluşturma/çoğaltma/silme, hazır başlangıç profilleri (Varsayılan, Odak Modu, Hafif Mod) ve doğrulamalı JSON dışa/içe aktarma.
- **Esnek Müdahale Modu:** Her profil için **Tamamen Gizle** (akışta boşluk bırakmadan yeniden sıralama) veya **Bulanıklaştır** (filtreleme sebebini gösteren etiket + tek tıkla "Göster/Tekrar Gizle").

---

## Kullanıcı Onayı Gerektiren Noktalar

> [!IMPORTANT]
> **Modül & Test Mimarisi:** Eklentinin derleme gerektirmemesi için paylaşılan çekirdek modüller (`defaults.js`, `parsers.js`, `filter-engine.js`, `storage.js`) hem Chrome Manifest V3 content script/popup/options ortamında (`globalThis.YTFilter`) hem de Node.js `node --test` birim testlerinde (`module.exports`) doğrudan çalışacak evrensel (UMD benzeri) yapıda yazılacaktır.

> [!NOTE]
> **Depolama Tercihi (`chrome.storage.local`):** Çoklu profiller ve uzun anahtar kelime/Regex listeleri `chrome.storage.sync`'in 100 KB sınırına takılabileceği için ayarlar 10 MB kotalı `chrome.storage.local` üzerinde tutulacaktır. Cihazlar arası taşıma JSON Dışa/İçe Aktar özelliği ile sağlanacaktır.

> [!NOTE]
> **Türkçe ve İngilizce YouTube Desteği:** YouTube arayüz diliniz Türkçe veya İngilizce olsa dahi izlenme sayısı (`1,2 B görüntüleme` vs `1.2B views` ayrımı dahil) ve yayın tarihi (`3 gün önce`, `2 hours ago` vb.) ayrıştırıcıları her iki dili de doğru çözecek şekilde tasarlanacaktır.

---

## Mimari Genel Bakış

```mermaid
flowchart TD
    subgraph UI["Kullanıcı Arayüzü"]
        P["Popup (Hızlı Kontrol & Canlı İstatistik)"]
        O["Options Sayfası (Profiller, Kurallar, Canlı Test, JSON)"]
    end

    subgraph Storage["Kalıcı Durum"]
        S[("chrome.storage.local\n(Profiller + Aktif Profil + Global Durum)")]
    end

    subgraph BG["Arka Plan"]
        SW["service-worker.js\n(Kurulum + Sekme Badge Sayacı)"]
    end

    subgraph CS["YouTube Sekmesi (Content Script)"]
        OBS["content.js\n(MutationObserver + yt-navigate-finish)"]
        DOM["dom-extractor.js\n(Home & Watch Kart Algılama + Metadata)"]
        PAR["parsers.js\n(Süre / İzlenme / Tarih TR+EN)"]
        ENG["filter-engine.js\n(Kural Değerlendirme Motoru)"]
        CSS["styles.css\n(Gizle / Grid Reflow / Bulanıklaştır)"]
    end

    P <--> S
    O <--> S
    S -- "storage.onChanged" --> OBS
    OBS --> DOM
    DOM --> PAR
    DOM --> ENG
    ENG -- "hide / blur / allow + sebep" --> OBS
    OBS --> CSS
    OBS -- "Filtrelenen Sayı" --> SW
    P -. "Canlı Sekme İstatistiği" .-> OBS
```

### Kural Değerlendirme Önceliği (`filter-engine.js`)

```mermaid
flowchart LR
    A["Video Kartı"] --> B{"Eklenti & Yüzey\nAktif mi?"}
    B -- Hayır --> ALLOW["Göster (allow)"]
    B -- Evet --> C{"Beyaz Liste\nModu?"}
    C -- "Sadece Eşleşenler\n(Strict)" --> D{"Beyaz Liste\nEşleşti mi?"}
    D -- Hayır --> BLOCK["Gizle / Bulanıklaştır\n(Sebep: Beyaz liste dışı)"]
    D -- Evet --> E["İçerik Türü &\nMetrik & Kara Liste"]
    C -- "İstisna (Override)" --> F{"Beyaz Liste\nEşleşti mi?"}
    F -- Evet --> ALLOW
    F -- Hayır --> E
    E -- "Kural Eşleşti" --> BLOCK2["Gizle / Bulanıklaştır\n(Eşleşen Kural Sebebi)"]
    E -- "Hiçbiri Eşleşmedi" --> ALLOW
```

---

## Önerilen Dosya Yapısı ve Değişiklikler

Proje klasörü (`/home/burak/Desktop/Projects/Youtube Filter`) şu anda boştur; tüm dosyalar sıfırdan oluşturulacaktır.

### 1. Manifest ve Eklenti Simgeleri

#### [NEW] [manifest.json](file:///home/burak/Desktop/Projects/Youtube%20Filter/manifest.json)
- Manifest V3 yapılandırması.
- İzinler: Yalnızca `storage` (gereksiz geniş izin yok).
- `content_scripts`: `*://www.youtube.com/*` üzerinde `document_idle` aşamasında sırasıyla `defaults.js`, `parsers.js`, `filter-engine.js`, `storage.js`, `dom-extractor.js`, `content.js` ve `styles.css`.
- `action`: `src/popup/popup.html` ve 16/48/128px PNG simgeler.
- `options_page`: `src/options/options.html`.
- `background.service_worker`: `src/background/service-worker.js`.

#### [NEW] `icons/icon16.png`, `icons/icon48.png`, `icons/icon128.png`
- Eklenti için temiz, yüksek kontrastlı filtre simgeleri (kırmızı/koyu YouTube uyumlu tema).

---

### 2. Paylaşılan Çekirdek Modüller (`src/shared/`)

#### [NEW] [defaults.js](file:///home/burak/Desktop/Projects/Youtube%20Filter/src/shared/defaults.js)
- Veri şeması versiyonu (`SCHEMA_VERSION = 1`).
- Profil şablon fabrikası (`createProfile(overrides)`) ve 3 hazır profil:
  1. **Varsayılan:** Ana sayfa + yan öneriler aktif, Gizle modu, Shorts gizli.
  2. **Odak Modu:** Shorts, Canlı, Yaklaşan, Mix, İzlenmiş (%10+) gizli; uzunluk/metrik filtreleri kolayca açılmaya hazır.
  3. **Hafif / Önizleme:** Bulanıklaştır modu aktif, sebep etiketi ve tıklayıp açma açık.

#### [NEW] [parsers.js](file:///home/burak/Desktop/Projects/Youtube%20Filter/src/shared/parsers.js)
- `normalizeText(str)`: Türkçe büyük/küçük harf duyarlı (`tr-TR`) normalizasyon (`İ` → `i`, birleştirici nokta temizliği).
- `parseDuration(text)`: `"4:12"` → `252`, `"1:05:30"` → `3930`; `"CANLI"`, `"LIVE"`, `"SHORTS"` gibi zaman olmayan rozetlerde `null` döner.
- `parseViewCount(text)`:
  - TR: `"1,2 Mn görüntüleme"` → `1200000`, `"450 B görüntüleme"` → `450000`, `"1,5 Mr görüntüleme"` → `1500000000`, `"12.345 görüntüleme"` → `12345`, `"Görüntüleme yok"` → `0`.
  - EN: `"1.2M views"` → `1200000`, `"450K views"` → `450000`, `"1.5B views"` → `1500000000`, `"12,345 views"` → `12345`, `"No views"` → `0`.
  - Bağlama göre `B` (TR `Bin` = `10^3` vs EN `Billion` = `10^9`) ayrımı.
- `parsePublishAgeDays(text)`:
  - TR (`saniye`, `dakika`, `saat`, `gün`, `hafta`, `ay`, `yıl` + `"önce"` / `"yayınlandı"`) ve EN (`second`, `minute`, `hour`, `day`, `week`, `month`, `year` + `"ago"` / `"Streamed"` / `"Premiered"`).
  - Tüm değerleri ondalıklı gün sayısına dönüştürür (`"12 saat önce"` → `0.5`).

#### [NEW] [filter-engine.js](file:///home/burak/Desktop/Projects/Youtube%20Filter/src/shared/filter-engine.js)
- `compileRule(rule)`: Metin veya Regex kuralını derler; hatalı Regex desenlerinde güvenli hata nesnesi döner (çökmez).
- `validateRegex(pattern, flags)`: Ayarlar ekranındaki canlı Regex doğrulama için yardımcı.
- `evaluateVideo(videoMeta, profile, context)`:
  - Girdi: `{ title, durationSec, views, ageDays, isShorts, isLive, isUpcoming, isMix, isWatched, watchedPercent, isMembersOnly }`.
  - Çıktı: `{ matched: boolean, action: 'allow' | 'hide' | 'blur', reason: string | null, category: string | null }`.
  - Metrik verisi kartta yoksa (ör. canlı yayında süre olmaması) yanlış pozitif gizleme yapmaz.

#### [NEW] [storage.js](file:///home/burak/Desktop/Projects/Youtube%20Filter/src/shared/storage.js)
- `loadState()` / `saveState(state)`: `chrome.storage.local` okuma/yazma + eksik alanları otomatik tamamlama/migrasyon.
- `exportConfig(state)`: Temiz, versiyonlu JSON çıktısı üretir.
- `validateAndImportConfig(rawJson, currentState, mode)`: `'replace'` veya `'merge'` modlarıyla şema doğrulamalı içe aktarma; geçersiz veride açıklayıcı Türkçe hata mesajı döner.

---

### 3. YouTube İçerik Betiği ve Stil (`src/content/`)

#### [NEW] [dom-extractor.js](file:///home/burak/Desktop/Projects/Youtube%20Filter/src/content/dom-extractor.js)
- Aktif sayfa tespiti (`detectSurface(location)`):
  - `'home'`: `pathname === '/'`
  - `'watch'`: `pathname === '/watch'`
  - Diğer sayfalar (`'other'`): Arama, Abonelikler, Kanal sayfalarına **dokunulmaz**.
- Hem klasik YouTube bileşenlerini (`ytd-rich-item-renderer`, `ytd-compact-video-renderer`, `ytd-compact-radio-renderer`, `ytd-compact-playlist-renderer`, `ytd-rich-shelf-renderer`, `ytd-reel-shelf-renderer`) hem de yeni nesil `yt-lockup-view-model` ve `grid-shelf-view-model` yapısını destekleyen seçiciler.
- Watch sayfasında yalnızca `#related` (`ytd-watch-next-secondary-results-renderer`) içindeki önerileri hedefler; aktif oynatma listesi panelini (`ytd-playlist-panel-renderer`) etkilemez.
- Karttan başlık, süre, izlenme, yayın tarihi, izlenme ilerleme çubuğu yüzdesi (`style.width`) ve rozet bayraklarını (`isShorts`, `isLive`, `isUpcoming`, `isMix`, `isMembersOnly`) çıkarır; hafif bir parmak izi (`fingerprint`) üreterek gereksiz yeniden hesaplamayı önler.

#### [NEW] [content.js](file:///home/burak/Desktop/Projects/Youtube%20Filter/src/content/content.js)
- `MutationObserver` + `requestAnimationFrame` / debounce (~120ms) ile sonsuz kaydırma (infinite scroll) ve asenkron rozet yüklemelerinde yüksek performanslı artımlı tarama.
- YouTube SPA geçiş olayları (`yt-navigate-finish`, `yt-page-data-updated`) ve `chrome.storage.onChanged` dinleyicileri; profil değiştiğinde sayfa yenilemeden anında yeniden uygulama.
- **Gizle Modu:** Kartlara `data-ytf-state="hidden"` özniteliği ekler; Home akışında boş satır/boşluk oluşmaması için yalnızca aktifken `html.ytf-home-reflow` sınıfı ile grid reflow uygular.
- **Bulanıklaştır Modu:** Kartlara `data-ytf-state="blurred"` özniteliği ekler ve içine kompakt bir overlay yerleştirir (sebep rozeti + "Göster" butonu; açıldığında köşede "Tekrar Gizle" butonu).
- Canlı sekme istatistiklerini (taranan, gizlenen, bulanıklaştırılan ve kategori kırılımı) tutar; `service-worker.js` ve `popup.js` ile mesajlaşır.

#### [NEW] [styles.css](file:///home/burak/Desktop/Projects/Youtube%20Filter/src/content/styles.css)
- Gizleme kuralları (`[data-ytf-state="hidden"] { display: none !important; }`).
- Home sayfası `ytd-rich-grid-row` satır birleştirme/reflow desteği.
- YouTube Açık ve Koyu tema (`html[dark]`) ile uyumlu bulanıklaştırma filtresi, sebep etiketi ve "Göster / Tekrar Gizle" buton stilleri.

---

### 4. Arka Plan Servis Çalışanı (`src/background/`)

#### [NEW] [service-worker.js](file:///home/burak/Desktop/Projects/Youtube%20Filter/src/background/service-worker.js)
- `chrome.runtime.onInstalled`: İlk kurulumda varsayılan profilleri `chrome.storage.local`'a yazar.
- Sekme başına eklenti simgesi üzerinde filtrelenen video sayısını gösteren badge güncellemesi (`chrome.action.setBadgeText`), eklenti duraklatıldığında `"OFF"` göstergesi.

---

### 5. Kullanıcı Arayüzü (`src/popup/` ve `src/options/`)

#### [NEW] `src/popup/popup.html`, `popup.css`, `popup.js`
- Kompakt (360px) hızlı kontrol paneli:
  - Üst başlık + Ana Aç/Kapat anahtarı
  - Aktif Profil seçici açılır menü
  - Yüzey hızlı geçişleri: **Ana Sayfa** / **Yan Öneriler**
  - Müdahale modu seçici: **Gizle** / **Bulanıklaştır**
  - Hızlı içerik türü etiketleri: Shorts, Canlı, Mix, İzlenmiş, Üyelere Özel
  - Hızlı kara liste ekleme kutusu (Enter ile anında aktif profile ekler)
  - Aktif YouTube sekmesi canlı istatistik özeti (kategori kırılımı ile)
  - **"Kapsamlı Ayarlar & Profiller"** butonu (`chrome.runtime.openOptionsPage()`)

#### [NEW] `src/options/options.html`, `options.css`, `options.js`
- Modern, karanlık/aydınlık uyumlu tam sayfa yönetim paneli:
  - **Sol Kenar Çubuğu:** Profil listesi, `+ Yeni Profil`, `Çoğalt`, `Yeniden Adlandır`, `Sil`, ayrıca **JSON Dışa Aktar** ve **JSON İçe Aktar** (Birleştir / Üzerine Yaz seçenekli).
  - **Sekmeli / Bölümlü Profil Editörü:**
    1. **Genel & Görünüm:** Yüzeyler (Ana Sayfa / Yan Öneriler), Müdahale Modu (Gizle / Bulanıklaştır), sebep gösterme ve tıklayıp açma seçenekleri.
    2. **Anahtar Kelime & Regex:** Kara Liste ve Beyaz Liste kural listeleri (her satırda Metin / Regex seçimi, büyük-küçük harf duyarsız, tek tıkla silme, canlı Regex sözdizimi kontrolü), Beyaz Liste modu (`İstisna` vs `Sadece Eşleşenleri Göster`) ve **Canlı Kural Test Kutusu** (örnek video başlığı/süre/izlenme/tarih girerek o profilin ne karar vereceğini anında görme).
    3. **Süre, İzlenme & Yayın Tarihi:** Min/Max süre (dakika), Min/Max izlenme (hızlı kısayol çipleri: `1B`, `10B`, `100B`, `1Mn`), Min/Max yaş (hızlı kısayollar: `1 gün`, `7 gün`, `30 gün`, `1 yıl` + özel gün).
    4. **İçerik Türleri:** Shorts (kartlar & raflar), Canlı Yayınlar, Yaklaşan/İlk Gösterim, Mix & Oynatma Listeleri, İzlenmiş Videolar (`%0–%100` ilerleme eşiği kaydırıcısı), Üyelere Özel.
  - Değişiklikler otomatik kaydedilir ve anlık bildirim ("Kaydedildi") gösterilir.

---

### 6. Otomatik Testler ve Dokümantasyon

#### [NEW] `tests/parsers.test.js`, `tests/filter-engine.test.js`, `tests/storage.test.js`
- Node.js yerleşik `node:test` + `node:assert/strict` ile sıfır bağımlılıklı kapsamlı birim test paketi.

#### [NEW] [README.md](file:///home/burak/Desktop/Projects/Youtube%20Filter/README.md)
- `chrome://extensions` üzerinden "Paketlenmemiş öğe yükle" (Load unpacked) adım adım kurulum rehberi ve özellik özeti.

---

## Doğrulama Planı

### Otomatik Testler
Uygulama sonrasında aşağıdaki komutla tüm birim testleri ve sözdizimi kontrolleri çalıştırılacaktır:
```bash
node --test tests/*.test.js
```
Test kapsamı:
- **Parsers (`parsers.test.js`):** Türkçe & İngilizce izlenme sayıları (özellikle TR `B` = Bin vs EN `B` = Billion ayrımı), süre formatları (`MM:SS`, `H:MM:SS`, canlı/shorts rozetleri), yayın tarihleri (`saniye`/`dakika`/`saat`/`gün`/`hafta`/`ay`/`yıl` ve İngilizce karşılıkları), Türkçe harf normalizasyonu (`İ`/`i`, `I`/`ı`).
- **Filter Engine (`filter-engine.test.js`):** Kara liste (metin + regex + hatalı regex güvenliği), Beyaz liste (`override` ve `strict` modları), süre/izlenme/yaş sınır koşulları, eksik metriklerde yanlış pozitif üretmeme, içerik türleri (Shorts, Live, Upcoming, Mix, Watched eşik yüzdesi, Members-only), gizle vs bulanıklaştır çıktıları ve öncelik sırası.
- **Storage (`storage.test.js`):** Varsayılan profil oluşturma, şema migrasyonu, JSON dışa aktarma, `replace` ve `merge` modlarında geçerli/geçersiz JSON içe aktarma doğrulaması.
- **Manifest & JS Sözdizimi Kontrolü:** `manifest.json` doğrulaması ve tüm `.js` dosyalarında `node --check` taraması.

### Manuel Doğrulama (Chrome Tarayıcıda)
1. Chrome'da `chrome://extensions` adresini açın, **Geliştirici modu (Developer mode)** anahtarını açın.
2. **Paketlenmemiş öğe yükle (Load unpacked)** butonuna tıklayıp `/home/burak/Desktop/Projects/Youtube Filter` klasörünü seçin; eklentinin hatasız yüklendiğini doğrulayın.
3. `https://www.youtube.com/` ana sayfasını açın:
   - Varsayılan profilde Shorts kartlarının ve Shorts raflarının gizlendiğini ve grid düzeninde boşluk kalmadığını kontrol edin.
   - Popup üzerinden modu **Bulanıklaştır** olarak değiştirin; filtrelenen kartların bulanıklaşıp sebep etiketi gösterdiğini ve **"Göster"** butonuna basınca açıldığını doğrulayın.
   - Popup'tan hızlı anahtar kelime ekleyip anında filtrelendiğini doğrulayın.
4. Bir video sayfasına (`/watch?v=...`) geçin (sayfa yenilemeden SPA geçişi):
   - Sağdaki yan önerilerde filtrelerin aktif çalıştığını, sol/üst oynatma listesinin ise bozulmadığını doğrulayın.
5. Arama (`/results`) ve Abonelikler (`/feed/subscriptions`) sayfalarına geçin:
   - Bu sayfalarda filtrelerin devre dışı kaldığını doğrulayın.
6. **Kapsamlı Ayarlar** sayfasını açın:
   - Yeni profil oluşturun, Regex + süre + izlenme + yayın tarihi kuralları ekleyin ve **Canlı Kural Test Kutusu** ile doğrulayın.
   - **JSON Dışa Aktar** yapın, bir kuralı değiştirin, ardından **JSON İçe Aktar** ile ayarların eksiksiz geri yüklendiğini doğrulayın.
