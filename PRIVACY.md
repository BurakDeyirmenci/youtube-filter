# Gizlilik Politikası (Privacy Policy) — YouTube için Öneri Filtresi

**Son güncelleme:** 2026-12-27

## Toplanan Veriler
**YouTube için Öneri Filtresi** eklentisi **hiçbir kişisel veriyi toplamaz, satmaz, üçüncü taraf sunuculara göndermez veya izlemez.**

## Yerel Depolama (`storage` izni)
- Eklenti yalnızca `chrome.storage.local` alanını kullanır.
- Burada saklanan veriler şunlardır:
  1. Kullanıcının oluşturduğu filtre profilleri, anahtar kelime/Regex kuralları, kategori ve metrik tercihleri ile tema ayarı.
  2. Performans amacıyla kısa süreli (7 gün) önbelleğe alınan herkese açık YouTube video metadata bilgileri (video kategorisi, süre, izlenme, yayın tarihi).
- Bu veriler yalnızca kullanıcının kendi tarayıcısında tutulur ve eklenti kaldırıldığında tarayıcı tarafından otomatik silinir.

## Ağ İstekleri
- Eklenti, yalnızca kullanıcı kategori/canlı tekrarı/eksik metrik filtresi etkinleştirdiğinde, `www.youtube.com` üzerinde herkese açık video detaylarını okumak için çerezsiz (`credentials: 'omit'`) aynı-köken istekler gönderir.
- Hiçbir harici sunucuya veya analiz servisine veri gönderilmez.

## İletişim
Sorularınız için GitHub deposundaki **Issues** bölümünü kullanabilirsiniz.
