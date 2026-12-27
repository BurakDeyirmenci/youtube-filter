# YouTube için Öneri Filtresi (v1.2.1 — Chrome / Brave Eklentisi)

YouTube **Ana Sayfa akışı (Home feed)** ve **video yan önerilerinde (Up Next)** sıfır derleme gerektiren, saf Vanilla JS + Manifest V3 tabanlı kapsamlı filtreleme eklentisi.

## Özellikler

- **Açık (Light), Koyu (Dark) & Sistem Teması:** Hem Popup başlığından tek tıkla hem Ayarlar sayfasından anında tema değişimi.
- **Tüm Filtrelerde Kara Liste / Beyaz Liste Modu:** Anahtar Kelime & Regex, Kategoriler, Video Uzunluğu, İzlenme Sayısı, Yayın Yaşı ve İçerik Türlerinin tamamı bağımsız olarak **Kara Liste (Engelle)** veya **Beyaz Liste (Sadece Bunları Göster)** olarak kullanılabilir.
- **Derin Metadata Destekli Kategori Filtresi (12 Yerleşik Kategori):** Resmi YouTube video kategorisi, video etiketleri ve Podcast platform bağlantıları (Spotify/Apple/Google Podcasts/Anchor) çerezsiz (`credentials: 'omit'`) derin analizle önbelleğe alınır — izleme geçmişinizi etkilemez.
- **Video Uzunluğu, İzlenme & Yayın Yaşı:** Hem Popup'tan hızlı süre kontrolü (`45 dk üstü`, `50 dk altı`, `20 dk altı` veya özel dk) hem Ayarlar'dan kapsamlı aralık kuralları; TR (`dk.`, `sa.`, `B`, `Mn`, `Mr`), EN (`K`, `M`, `B`) ve kompakt (`47 B • 5 yıl önce`) formatları destekli.
- **İçerik Türü Filtreleri:** Shorts (kartlar + Shorts rafları), Canlı Yayınlar, **Canlı Yayın Tekrarları (VOD — resmi `isLiveContent` destekli)**, Yaklaşan/İlk Gösterim, Mix & Oynatma Listeleri, İzlenmiş Videolar (`%0–%100` eşik) ve Üyelere Özel.
- **8 Hazır Profil & JSON Yedekleme:** *Varsayılan*, *Odak / Ders Modu*, *Sadece Yazılım & Eğitim*, *Uzun İçerik (30+ dk)*, *Kısa Mola (20 dk altı)*, *Yayın & Tekrar Temizleyici*, *Sadece Taze İçerik (30 Gün)* ve *Hafif / Önizleme (Bulanık)* + Canlı Kural Test Alanı + JSON Dışa/İçe Aktar.

## Kurulum (Brave / Chrome)

1. Tarayıcıda `brave://extensions` (veya `chrome://extensions`) adresini açın.
2. **Geliştirici modu (Developer mode)** anahtarını açın.
3. **Paketlenmemiş öğe yükle (Load unpacked)** butonuna tıklayıp bu klasörü seçin.
4. `https://www.youtube.com/` sayfasını açıp (veya yenileyip) eklenti simgesine tıklayın.

## Testleri Çalıştırma

```bash
node --test tests/*.test.js
```

## Gizlilik

Tüm ayarlar yalnızca yerel tarayıcı depolamasında (`chrome.storage.local`) saklanır. Detaylar için [PRIVACY.md](PRIVACY.md) dosyasına bakın.
