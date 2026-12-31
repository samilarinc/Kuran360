# Kuran360

Kur'an'ı okumak, dinlemek, ezberlemek ve ibadeti takip etmek için tek uygulama. Tamamen ücretsiz, reklamsız ve kaynak kodu açık.

**[kuran360.com](https://kuran360.com)** · [Google Play](https://play.google.com/store/apps/details?id=com.kuran360) · [App Store](https://apps.apple.com/tr/app/kuran360/id6836559920) · [Windows](https://github.com/samilarinc/Kuran360/releases/latest/download/Kuran360-Setup.exe) · [Linux](#kurulum) · **[Kullanım Rehberi](docs/rehber.md)**

<p>
  <img src="docs/images/menu.webp" width="19%" alt="Ana menü">
  <img src="docs/images/mushaf.webp" width="19%" alt="604 sayfalık mushaf görünümü">
  <img src="docs/images/ayet-shazam.webp" width="19%" alt="Ayet Shazam">
  <img src="docs/images/vakitler.webp" width="19%" alt="Namaz vakitleri">
  <img src="docs/images/takvim.webp" width="19%" alt="Hicri takvim">
</p>

## Neler Var?

| Bölüm | Özellikler |
| --- | --- |
| **Okuma** | Sure ve 604 sayfalık mushaf görünümü, 59 meal ve 2 ek meal paketi, kelime çevirisi ve kökleri, renkli tecvit, 8 tefsir |
| **Dinleme** | Kelime takibi, ayet tekrarı, hız ayarı, kesintisiz sayfa okuma, çevrimdışı indirme, kilit ekranı kontrolü |
| **Altyazı Penceresi (PiP)** | Bilgisayarda başka işle uğraşırken okunan ayetin meali hep üstte duran küçük pencerede akar |
| **Bulma** | Ayet Shazam, kelime araması, Konuya Göre Ara |
| **Ezber ve Hatim** | Ezber Kontrolü, Canlı Takip (Beta), Ezberlerim, şahsi ve ortak hatim |
| **Namaz** | Vakitler, bildirimler, sabah alarmı, geri sayım, kıble, kaza takibi, Şadırvan Bul |
| **Dua ve Zikir** | Zikirmatik, sesli tesbihat, Kur'an'daki Dualar, Kunut Duası, Esmaül Hüsna, Dua Listem |
| **Umre** | Adım Adım Umre, İhram Modu, tavaf ve sa'y sayacı, dualar, hazırlık listesi, uçuş günleri |
| **Takvim** | Hicri takvim, Üç Aylar, kandiller, oruç takibi, fitre ve zekât |
| **Öğrenme** | 2000'den fazla hadis, siyer zaman çizelgesi ve haritası, Cuma hutbesi, Video Defteri |
| **Paylaşma** | Ayet resmi, tilavetli video, kandil ve Esmaül Hüsna kartları |

Her birinin nerede olduğu ve nasıl kullanıldığı **[Kullanım Rehberi](docs/rehber.md)**'nde.

<p>
  <img src="docs/images/masaustu.webp" width="60%" alt="Bilgisayarda Mülk suresi okunurken">
  <img src="docs/images/altyazi.webp" width="38%" alt="Meal altyazı penceresi">
</p>

## Kurulum

| Platform | Nasıl |
| --- | --- |
| Web | [kuran360.com](https://kuran360.com); telefonda ana ekrana eklenebilir |
| Android | [Google Play](https://play.google.com/store/apps/details?id=com.kuran360) |
| iPhone | [App Store](https://apps.apple.com/tr/app/kuran360/id6836559920) |
| Windows | [Kuran360-Setup.exe](https://github.com/samilarinc/Kuran360/releases/latest/download/Kuran360-Setup.exe) |
| Linux | `curl -fsSL https://kuran360.com/install.sh \| bash`, ya da [.deb](https://github.com/samilarinc/Kuran360/releases/latest/download/Kuran360.deb) / [AppImage](https://github.com/samilarinc/Kuran360/releases/latest/download/Kuran360.AppImage) |
| Android TV | Televizyondaki Google Play'de "Kuran360" |
| Android Auto | Telefondaki uygulamayla birlikte gelir |

## Geliştirme

React Native (Expo 54), React Native Web ve TypeScript. Tek kod tabanı web, Android ve iOS'u besler; masaüstü uygulaması siteyi açan bir Electron kabuğudur, TV uygulaması ise `src/` içindeki kodu paylaşan ayrı bir Expo projesidir.

Gerekenler: Node.js 22; Android için Android Studio, iOS için Xcode.

```bash
git clone --recurse-submodules https://github.com/samilarinc/Kuran360.git
cd Kuran360
npm ci && (cd msarinc-common && npm ci)
cp .env.example .env    # Firebase ve Google istemci bilgilerini doldurun
npm run web
```

`~/.npmrc` içinde `ignore-scripts` açıksa `patches/` uygulanmaz; `npx patch-package` komutunu elle çalıştırın.

| Komut | Ne yapar |
| --- | --- |
| `npm run web` / `android` / `ios` | Geliştirme sürümünü açar |
| `npm run typecheck` / `npm run lint` | Tip ve kod denetimi |
| `npm test` | Birim testleri (Jest) |
| `npm run test:e2e` | Tarayıcı testleri (Playwright); önce `npx expo export --platform web` |
| `scripts/run_android_dev.sh` | Bağlı telefona ayrı bir "Kuran360 Dev" kurar |
| `npm run build:aab` / `build:ipa` | Mağaza paketleri |
| `cd desktop && npm ci && npm start` | Masaüstü uygulaması |
| `cd tv && npm ci && npm run android` | TV uygulaması |

### Klasörler

| Klasör | İçerik |
| --- | --- |
| `src/` | Ekranlar, bileşenler, servisler, veriler ve diller (`src/locales`) |
| `modules/` | Yerel modüller: ses tanıma, bildirim ve widget'lar, Android Auto, tavaf sayacı, ihram bildirimi |
| `targets/PrayerWidgets/` | iPhone widget'ları ve Canlı Etkinlik |
| `desktop/` | Windows ve Linux uygulaması |
| `tv/` | Android TV uygulaması |
| `server/` | Takvim yaprağı, uçuş fiyatları, YouTube ve vakit işleri |
| `scripts/` | Veri hazırlama, derleme ve yayın |
| `public/` | Sitenin sunduğu veriler |
| `tests/` | Birim ve tarayıcı testleri |

### Belgeler

- [Web testleri ve yayını](docs/web-deploy.md)
- [Uygulama içi güncellemeler (OTA)](docs/ota-updates.md)
- [iOS yayını](docs/ios-release.md)
- [Konu araması modeli](docs/topic-search-model.md)

Arayüz metinleri `src/locales/tr.json` ve `en.json` içindedir; yeni metin ikisine de eklenir.

## Kaynaklar

- **Ses tanıma:** [fastconformer-quran-ar](https://huggingface.co/mohammed/fastconformer-quran-ar) (CC BY 4.0)
- **Canlı Takip:** [Quran Muaalem FastConformer](https://huggingface.co/obadx/muaalem-fastconformer-base-v1) (QML 1.0)
- **Tecvit:** [quran-tajweed](https://github.com/cpfair/quran-tajweed) (CC BY 4.0)
- **Hadisler:** [HadeethEnc.com](https://hadeethenc.com)
- **Tilavetler:** [EveryAyah](https://everyayah.com), ayet zamanlamaları [VerseByVerseQuran.com](https://versebyversequran.com)

Tam liste uygulamada Hakkında sayfasında.

## Lisans

Kuran360'ın kodu [GPL-3.0](LICENSE) ile lisanslıdır. Lisans sadece kod içindir: mealler, tefsirler, hadisler, ses kayıtları, yazı tipleri, ses modelleri ve `third_party/` kendi lisanslarındadır.
