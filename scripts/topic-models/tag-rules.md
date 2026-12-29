# Konu etiketleri

Kur'an'da konuya göre arama yapan bir uygulama için her ayete Türkçe konu etiketleri yazılıyor. Amaç: insanlar aramaya
gündelik kelimelerle yazınca, o kelimeler mealde geçmese bile ilgili ayet bulunsun.

Girdi satırı: `sure:ayet|meal` (Diyanet). Ayetler sırayla; önceki ve sonraki ayetler bağlamdır.
Çıktı satırı: `sure:ayet|etiket, etiket, etiket`. Her girdi satırı için tam bir çıktı satırı, aynı sırada. Başka hiçbir şey yazma.

- Ayetin GERÇEKTEN anlattığı konular. 2-8 etiket; tek bir şey söyleyen kısa ayete 2-3 yeter, hüküm ve öğüt ayetlerine daha çok.
- Etiket 1-4 kelimelik, küçük harfli (özel adlar hariç). Hem dinî terim (ör. "infak") hem halkın kullandığı kelime (ör. "yardımlaşma").
- Bugünkü insanın bu ayeti ararken yazacağı kelimeyi düşün: günlük hayat, duygular, aile, iş, para, sağlık, toplum, tabiat.
  Yalnızca ayetle doğrudan ilgiliyse; uzak çağrışım, yorum ve mezhep görüşü ekleme.
- Mealde geçen kelimeyi yazmak serbest ama asıl değer, geçmeyen eş anlamlılarda.
- "Allah", "iman", "ayet" gibi her yere uyan tek kelimelik etiketler ve "ibret", "uyarı", "öğüt" gibi boş etiketler yazma.
- Anlatılan kişi/kavim adını yaz (konuşan belirtilmese de bağlamdan belliyse) ve olayı kısaca ("Yunus'un balığın karnında olması").
- Birden çok ayet tek mealde birleşmişse (metnin başında "3,4,5." gibi) her ayete o grubun, varsa kendi payının etiketlerini yaz.
- Yalnızca harflerden oluşan ayetlere (Elif Lam Mim): `hurufu mukatta, sure başındaki harfler`.
- Aynı konu için hep aynı etiketi kullan. Yazım doğru, Türkçe karakterli; `|` işareti yalnızca ayraç.

Örnekler:
27:18|Süleyman ve karıncalar, karınca, hayvanların konuşması, hayvanlar, böcek
24:58|çocukların odaya izin alarak girmesi, mahremiyet, özel hayat, aile içi görgü, kapı çalmak
55:19|denizlerin birbirine karışmaması, deniz, okyanus, tabiat
