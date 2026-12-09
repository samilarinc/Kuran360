/**
 * The Prophet's life as a timeline: our own short texts, written for the app, each pointing to the TDV İslâm
 * Ansiklopedisi article that covers it. Dates follow the widely used reckoning; where the sources disagree the text
 * says so. A Hijri month and day is given only where it is well known and commonly marked, so the Hijri calendar can
 * show the event on that day.
 */

export type SiyerPeriod = 'beforeProphethood' | 'mecca' | 'hijra' | 'medina';

export const SIYER_PERIODS: SiyerPeriod[] = ['beforeProphethood', 'mecca', 'hijra', 'medina'];

export interface SiyerEvent {
    id: string;
    period: SiyerPeriod;
    /** Gregorian year, or a span like "610–613" */
    year: string;
    /** The year is approximate */
    approx?: boolean;
    /** Hijri year from the Hijra on (1 = the year of the Hijra) */
    hijriYear?: number;
    /** A Hijri month (1–12), and the day when it is commonly marked */
    hijriMonth?: number;
    hijriDay?: number;
    place: { tr: string; en: string };
    title: { tr: string; en: string };
    body: { tr: string; en: string };
    /** Slug of the TDV İslâm Ansiklopedisi article; the article on the Prophet otherwise */
    tdv?: string;
}

export const TDV_BASE_URL = 'https://islamansiklopedisi.org.tr/';
export const tdvUrl = (event: SiyerEvent) => `${TDV_BASE_URL}${event.tdv ?? 'muhammed'}`;

export const SIYER_EVENTS: SiyerEvent[] = [
    // ── Before prophethood ──────────────────────────────────────────────────────
    {
        id: 'fil',
        period: 'beforeProphethood',
        year: '570',
        place: { tr: 'Mekke', en: 'Mecca' },
        title: { tr: 'Fil Vak‘ası', en: 'The Year of the Elephant' },
        body: {
            tr: 'Yemen valisi Ebrehe, fillerle donattığı ordusuyla Kâbe\'yi yıkmak için Mekke\'ye yürüdü. Ordu Mekke\'ye giremeden helak oldu; Fîl sûresi bu olayı anlatır. Araplar bu yılı "Fil Yılı" diye andı ve Peygamberimiz bu yıl dünyaya geldi.',
            en: 'Abraha, governor of Yemen, marched on Mecca with an army and elephants to destroy the Kaaba. The army perished before it could enter the city; Surah al-Fil tells of it. The Arabs called it the Year of the Elephant, and the Prophet was born that year.',
        },
        tdv: 'fil-vakasi',
    },
    {
        id: 'birth',
        period: 'beforeProphethood',
        year: '571',
        hijriMonth: 3,
        hijriDay: 12,
        place: { tr: 'Mekke', en: 'Mecca' },
        title: { tr: 'Doğumu', en: 'His birth' },
        body: {
            tr: 'Hz. Muhammed, Kureyş kabilesinin Hâşimoğulları kolundan Abdullah ile Âmine\'nin oğlu olarak Mekke\'de doğdu. Babası o doğmadan önce vefat etmişti. Doğum günü kaynaklarda farklı verilir; yaygın kabul 12 Rebîülevvel\'dir ve bu gece Mevlid Kandili olarak anılır.',
            en: 'Muhammad was born in Mecca to Abdullah and Amina, of the Banu Hashim clan of Quraysh. His father had died before he was born. The sources give different days; the widely accepted one is 12 Rabi al-Awwal, kept as the night of the Mawlid.',
        },
        tdv: 'muhammed',
    },
    {
        id: 'halime',
        period: 'beforeProphethood',
        year: '571–575',
        place: { tr: 'Benî Sa‘d yurdu', en: 'Lands of Banu Sa\'d' },
        title: { tr: 'Süt annesi Halîme\'nin yanında', en: 'With his foster mother Halima' },
        body: {
            tr: 'Mekkeliler çocuklarını sağlıklı büyüsünler diye çöldeki kabilelere emanet ederdi. Peygamberimiz de Benî Sa‘d kabilesinden Halîme\'ye verildi ve dört beş yaşına kadar onun yanında kaldı. Göğsünün yarılması (şakk-ı sadr) olayı bu yıllarda anlatılır.',
            en: 'Meccans gave their infants to desert tribes to grow up healthy. The Prophet was given to Halima of the Banu Sa\'d and stayed with her until he was four or five. The opening of his chest (shaqq al-sadr) is told of these years.',
        },
        tdv: 'halime',
    },
    {
        id: 'amine',
        period: 'beforeProphethood',
        year: '577',
        place: { tr: 'Ebvâ', en: 'Abwa' },
        title: { tr: 'Annesi Âmine\'nin vefatı', en: 'His mother Amina dies' },
        body: {
            tr: 'Âmine, oğlunu Medine\'deki akrabalarına ve babasının kabrine götürdü. Dönüş yolunda Ebvâ\'da hastalanıp vefat etti. Altı yaşındaki Muhammed\'i dadısı Ümmü Eymen Mekke\'ye, dedesi Abdülmuttalib\'e getirdi.',
            en: 'Amina took her son to visit relatives in Medina and his father\'s grave. On the way back she fell ill and died at Abwa. Umm Ayman, his nurse, brought the six-year-old back to his grandfather Abd al-Muttalib in Mecca.',
        },
        tdv: 'amine',
    },
    {
        id: 'ebu-talib',
        period: 'beforeProphethood',
        year: '579',
        place: { tr: 'Mekke', en: 'Mecca' },
        title: { tr: 'Ebû Tâlib\'in himayesi', en: 'In Abu Talib\'s care' },
        body: {
            tr: 'Dedesi Abdülmuttalib sekiz yaşındayken vefat edince amcası Ebû Tâlib onu yanına aldı. Ebû Tâlib, ömrünün sonuna kadar yeğenini korudu; peygamberlikten sonra gelen baskılarda da himayesini çekmedi.',
            en: 'When his grandfather Abd al-Muttalib died, the eight-year-old was taken in by his uncle Abu Talib. Abu Talib protected his nephew for the rest of his life, and did not withdraw that protection when the persecution came after the call.',
        },
        tdv: 'ebu-talib',
    },
    {
        id: 'bahira',
        period: 'beforeProphethood',
        year: '583',
        approx: true,
        place: { tr: 'Busrâ (Şam yolu)', en: 'Bosra (road to Syria)' },
        title: { tr: 'Şam yolculuğu ve Rahip Bahîrâ', en: 'The journey to Syria and the monk Bahira' },
        body: {
            tr: 'On iki yaşlarındayken amcasıyla ticaret kervanına katılıp Şam\'a doğru yola çıktı. Rivayete göre Busrâ\'da Rahip Bahîrâ onda peygamberlik alametleri gördü ve Ebû Tâlib\'e yeğenini iyi korumasını söyledi.',
            en: 'At about twelve he joined his uncle\'s trading caravan to Syria. According to the reports, at Bosra the monk Bahira saw signs of prophethood in him and told Abu Talib to guard his nephew well.',
        },
        tdv: 'bahira',
    },
    {
        id: 'hilfulfudul',
        period: 'beforeProphethood',
        year: '590',
        approx: true,
        place: { tr: 'Mekke', en: 'Mecca' },
        title: { tr: 'Hılfu\'l-fudûl', en: 'The Pact of the Virtuous (Hilf al-Fudul)' },
        body: {
            tr: 'Mekke\'de malı gasbedilen bir yabancının hakkını alamaması üzerine bazı Kureyş aileleri, zulme uğrayan kim olursa olsun yanında duracaklarına söz verdi. Gençliğinde bu cemiyete katılan Peygamberimiz, yıllar sonra bile böyle bir çağrıya yine koşacağını söylemiştir.',
            en: 'After a stranger in Mecca could not get back goods taken from him, several Quraysh families pledged to stand by anyone wronged, whoever they were. The Prophet joined the pact as a young man and said years later that he would answer such a call again.',
        },
    },
    {
        id: 'hatice',
        period: 'beforeProphethood',
        year: '595',
        place: { tr: 'Mekke', en: 'Mecca' },
        title: { tr: 'Hz. Hatice ile evliliği', en: 'Marriage to Khadija' },
        body: {
            tr: 'Dürüstlüğüyle "el-Emîn" diye tanınan Muhammed, Mekkeli tüccar Hatice\'nin kervanını Şam\'a götürdü. Hatice onun ahlâkından etkilenerek evlenme teklif etti. Yirmi beş yaşında evlendiler; Hz. Hatice vefatına kadar en büyük destekçisi oldu.',
            en: 'Known as al-Amin, the trustworthy, Muhammad led the Meccan merchant Khadija\'s caravan to Syria. Moved by his character, she proposed marriage. They married when he was twenty-five, and she was his greatest support until her death.',
        },
        tdv: 'hatice',
    },
    {
        id: 'hacerulesved',
        period: 'beforeProphethood',
        year: '605',
        place: { tr: 'Kâbe', en: 'The Kaaba' },
        title: { tr: 'Kâbe\'nin tamiri ve Hacerülesved', en: 'Rebuilding the Kaaba and the Black Stone' },
        body: {
            tr: 'Kâbe yeniden yapılırken Hacerülesved\'i yerine koyma şerefi için kabileler arasında çekişme çıktı. Hakem kabul edilen Muhammed taşı bir örtüye koydu, her kabilenin reisine bir ucundan tutturdu ve taşı kendi eliyle yerine yerleştirdi.',
            en: 'When the Kaaba was rebuilt, the clans quarrelled over who would set the Black Stone back in place. Chosen as arbiter, Muhammad placed the stone on a cloth, had a chief of every clan hold its edge, and set it in place with his own hands.',
        },
        tdv: 'hacerulesved',
    },

    // ── Mecca: the call ─────────────────────────────────────────────────────────
    {
        id: 'vahiy',
        period: 'mecca',
        year: '610',
        hijriMonth: 9,
        place: { tr: 'Hira mağarası', en: 'Cave of Hira' },
        title: { tr: 'İlk vahiy', en: 'The first revelation' },
        body: {
            tr: 'Kırk yaşlarında, inzivaya çekildiği Hira mağarasında Cebrâil gelerek "Oku!" dedi ve Alak sûresinin ilk âyetleri indi. Olay Ramazan ayında, Kadir gecesinde yaşandı. Eve titreyerek dönen Peygamberimize ilk inanan Hz. Hatice oldu.',
            en: 'At about forty, in the cave of Hira where he went to be alone, Gabriel came and said "Read!", and the first verses of Surah al-Alaq were revealed. It happened in Ramadan, on the Night of Power. Khadija, to whom he came home shaken, was the first to believe.',
        },
        tdv: 'vahiy',
    },
    {
        id: 'gizli-davet',
        period: 'mecca',
        year: '610–613',
        place: { tr: 'Dârülerkam', en: 'House of al-Arqam' },
        title: { tr: 'Gizli davet', en: 'The quiet call' },
        body: {
            tr: 'İlk üç yıl davet yakın çevreyle sınırlı kaldı. Hz. Hatice\'nin ardından Hz. Ali, Zeyd b. Hârise ve Hz. Ebû Bekir iman etti. Müslümanlar Erkam b. Ebü\'l-Erkam\'ın Safâ tepesi yakınındaki evinde toplanıp Kur\'an öğrendi.',
            en: 'For the first three years the call stayed within a close circle. After Khadija, Ali, Zayd ibn Haritha and Abu Bakr believed. The Muslims met in the house of al-Arqam near Safa to learn the Quran.',
        },
        tdv: 'darulerkam',
    },
    {
        id: 'acik-davet',
        period: 'mecca',
        year: '613',
        place: { tr: 'Safâ tepesi', en: 'Mount Safa' },
        title: { tr: 'Açık davet', en: 'The open call' },
        body: {
            tr: '"En yakın akrabanı uyar" âyeti inince Peygamberimiz Safâ tepesine çıkıp Kureyş\'i çağırdı ve onları tek Allah\'a inanmaya davet etti. Amcası Ebû Leheb başta olmak üzere ileri gelenlerin düşmanlığı bundan sonra açığa çıktı.',
            en: 'When the verse "Warn your nearest kin" came, the Prophet climbed Mount Safa, called Quraysh together and invited them to believe in the One God. From then on the hostility of the leading men, his uncle Abu Lahab first among them, was open.',
        },
        tdv: 'muhammed',
    },
    {
        id: 'habesistan',
        period: 'mecca',
        year: '615',
        place: { tr: 'Habeşistan', en: 'Abyssinia' },
        title: { tr: 'Habeşistan\'a hicret', en: 'The migration to Abyssinia' },
        body: {
            tr: 'Baskılar ağırlaşınca Peygamberimiz bazı Müslümanların, adaletiyle bilinen Necâşî\'nin ülkesi Habeşistan\'a gitmesine izin verdi. Önce küçük bir grup, ardından seksenden fazla kişi gitti. Kureyş elçileri onları geri istedi ama Necâşî Müslümanları korudu.',
            en: 'As persecution grew, the Prophet allowed some Muslims to go to Abyssinia, whose king, the Negus, was known for his justice. A small group went first, then more than eighty. Quraysh sent envoys to bring them back, but the Negus protected them.',
        },
        tdv: 'habesistan',
    },
    {
        id: 'hamza-omer',
        period: 'mecca',
        year: '616',
        place: { tr: 'Mekke', en: 'Mecca' },
        title: { tr: 'Hz. Hamza ile Hz. Ömer\'in Müslüman olması', en: 'Hamza and Umar become Muslims' },
        body: {
            tr: 'Amcası Hz. Hamza, Ebû Cehil\'in yeğenine hakaret ettiğini duyunca Müslüman olduğunu açıkladı. Kısa süre sonra Hz. Ömer de iman etti. İkisinin katılması Müslümanlara güç verdi; Kâbe\'de açıkça namaz kılınmaya başlandı.',
            en: 'His uncle Hamza declared himself a Muslim on hearing that Abu Jahl had insulted his nephew. Soon after, Umar believed too. Their joining gave the Muslims strength, and they began to pray openly at the Kaaba.',
        },
        tdv: 'omer',
    },
    {
        id: 'boykot',
        period: 'mecca',
        year: '616–619',
        place: { tr: 'Şi‘b-i Ebû Tâlib', en: 'The valley of Abu Talib' },
        title: { tr: 'Boykot yılları', en: 'The boycott' },
        body: {
            tr: 'Kureyş, Hâşimoğulları ile alışveriş ve evliliği yasaklayan bir belge yazıp Kâbe\'ye astı. Peygamberimiz, ailesi ve Müslümanlar yaklaşık üç yıl Ebû Tâlib mahallesinde açlık ve yoklukla kuşatıldı. Boykot, bazı Mekkelilerin vicdanı ağır basınca kaldırıldı.',
            en: 'Quraysh hung a pact in the Kaaba forbidding trade and marriage with the Banu Hashim. For about three years the Prophet, his clan and the Muslims were shut in Abu Talib\'s quarter in hunger and want. It was lifted when some Meccans\' conscience prevailed.',
        },
        tdv: 'ebu-talib',
    },
    {
        id: 'huzun',
        period: 'mecca',
        year: '619',
        place: { tr: 'Mekke', en: 'Mecca' },
        title: { tr: 'Hüzün yılı', en: 'The Year of Sorrow' },
        body: {
            tr: 'Boykotun bitiminden kısa süre sonra önce amcası Ebû Tâlib, ardından eşi Hz. Hatice vefat etti. En büyük koruyucusunu ve en yakın destekçisini aynı yıl kaybettiği için bu yıl "Senetü\'l-hüzn" (hüzün yılı) diye anılır.',
            en: 'Soon after the boycott ended, first his uncle Abu Talib and then his wife Khadija died. Having lost his protector and his closest support in the same year, it is remembered as the Year of Sorrow.',
        },
        tdv: 'senetul-huzn',
    },
    {
        id: 'taif',
        period: 'mecca',
        year: '619',
        place: { tr: 'Tâif', en: 'Ta\'if' },
        title: { tr: 'Tâif yolculuğu', en: 'The journey to Ta\'if' },
        body: {
            tr: 'Mekke\'de destek kalmayınca Zeyd b. Hârise ile Tâif\'e gidip Sakîf kabilesini İslâm\'a davet etti. Reddedildi, taşlanarak şehirden çıkarıldı. Yaralı hâlde bir bağa sığınıp ettiği dua, sabrın ve tevekkülün örneği olarak anlatılır.',
            en: 'With no support left in Mecca, he went with Zayd ibn Haritha to Ta\'if and invited the Thaqif tribe to Islam. He was refused and driven out with stones. The prayer he made, wounded, in a garden outside the town is remembered as a model of patience and trust in God.',
        },
        tdv: 'taif',
    },
    {
        id: 'mirac',
        period: 'mecca',
        year: '621',
        approx: true,
        hijriMonth: 7,
        hijriDay: 27,
        place: { tr: 'Mekke – Kudüs', en: 'Mecca – Jerusalem' },
        title: { tr: 'İsrâ ve Mi‘rac', en: 'The Night Journey and the Ascension' },
        body: {
            tr: 'Bir gece Mescid-i Harâm\'dan Mescid-i Aksâ\'ya götürüldü (İsrâ), oradan göklere yükseltildi (Mi‘rac). Beş vakit namaz bu gece farz kılındı. Tarihi kaynaklarda farklı verilir; yaygın olarak 27 Recep gecesi Mi‘rac Kandili olarak anılır.',
            en: 'One night he was taken from the Sacred Mosque to al-Aqsa (the Isra) and from there raised to the heavens (the Mi\'raj). The five daily prayers were made obligatory that night. The sources differ on the date; it is commonly kept on the night of 27 Rajab.',
        },
        tdv: 'mirac',
    },
    {
        id: 'akabe-1',
        period: 'mecca',
        year: '621',
        hijriMonth: 12,
        place: { tr: 'Akabe (Mina)', en: 'Aqaba (Mina)' },
        title: { tr: 'Birinci Akabe Biatı', en: 'The First Pledge of Aqaba' },
        body: {
            tr: 'Bir yıl önce iman eden Medineliler, hac mevsiminde on iki kişi olarak geldi ve Akabe\'de Peygamberimize şirk koşmamak, hırsızlık ve zina yapmamak üzere biat etti. Onlara Kur\'an öğretmesi için Mus‘ab b. Umeyr Medine\'ye gönderildi.',
            en: 'Medinans who had believed the year before came at the pilgrimage, twelve of them, and pledged at Aqaba not to associate anything with God, steal or commit adultery. Mus\'ab ibn Umayr was sent back with them to teach the Quran.',
        },
        tdv: 'akabe-biatlari',
    },
    {
        id: 'akabe-2',
        period: 'mecca',
        year: '622',
        hijriMonth: 12,
        place: { tr: 'Akabe (Mina)', en: 'Aqaba (Mina)' },
        title: { tr: 'İkinci Akabe Biatı', en: 'The Second Pledge of Aqaba' },
        body: {
            tr: 'Ertesi hac mevsiminde yetmiş beş kadar Medineli Müslüman gelip Peygamberimizi kendi aileleri gibi koruyacaklarına söz verdi ve onu Medine\'ye davet etti. Bu biat hicretin yolunu açtı.',
            en: 'At the next pilgrimage about seventy-five Muslims from Medina came, pledged to protect the Prophet as they would their own families, and invited him to Medina. This pledge opened the way to the Hijra.',
        },
        tdv: 'akabe-biatlari',
    },

    // ── The Hijra ───────────────────────────────────────────────────────────────
    {
        id: 'hicret',
        period: 'hijra',
        year: '622',
        hijriYear: 1,
        place: { tr: 'Mekke – Sevr mağarası', en: 'Mecca – Cave of Thawr' },
        title: { tr: 'Hicret', en: 'The Hijra' },
        body: {
            tr: 'Müslümanlar gruplar hâlinde Medine\'ye göçtü. Kureyş Peygamberimizi öldürmeye karar verdiği gece Hz. Ali yatağında kaldı; o Hz. Ebû Bekir ile çıkıp üç gün Sevr mağarasında saklandı, sonra sahil yolundan Medine\'ye yöneldi. Hz. Ömer döneminde bu olay Hicrî takvimin başlangıcı kabul edildi.',
            en: 'The Muslims left for Medina in groups. On the night Quraysh resolved to kill the Prophet, Ali lay in his bed while he left with Abu Bakr, hid three days in the cave of Thawr, and then took the coastal road to Medina. Under Umar this event was made the start of the Hijri calendar.',
        },
        tdv: 'hicret',
    },
    {
        id: 'kuba',
        period: 'hijra',
        year: '622',
        hijriYear: 1,
        hijriMonth: 3,
        hijriDay: 8,
        place: { tr: 'Kubâ', en: 'Quba' },
        title: { tr: 'Kubâ\'ya varış ve Kubâ Mescidi', en: 'Arrival at Quba and its mosque' },
        body: {
            tr: 'Yaygın rivayete göre 8 Rebîülevvel\'de Medine\'nin girişindeki Kubâ köyüne ulaştı ve birkaç gün kaldı. Burada temeli takvâ üzerine kurulan ilk mescid olan Kubâ Mescidi\'ni yaptı.',
            en: 'By the common account he reached Quba, at the edge of Medina, on 8 Rabi al-Awwal and stayed a few days. There he built the Quba Mosque, the first mosque founded on piety.',
        },
        tdv: 'kuba-mescidi',
    },
    {
        id: 'medine',
        period: 'hijra',
        year: '622',
        hijriYear: 1,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Medine\'ye giriş ve Mescid-i Nebevî', en: 'Entering Medina and the Prophet\'s Mosque' },
        body: {
            tr: 'Kubâ\'dan çıkınca yolda ilk cuma namazını kıldırdı ve büyük sevinçle karşılanarak Yesrib\'e girdi; şehir bundan sonra "Medîne-tü\'n-Nebî" diye anıldı. Devesinin çöktüğü yere Mescid-i Nebevî yapıldı; yanında Suffe, ilk eğitim yeri oldu.',
            en: 'Leaving Quba, he led the first Friday prayer on the way and entered Yathrib to a joyful welcome; the city came to be called Madinat al-Nabi. The Prophet\'s Mosque was built where his camel knelt, and the Suffa beside it became the first place of learning.',
        },
        tdv: 'mescid-i-nebevi',
    },
    {
        id: 'muahat',
        period: 'hijra',
        year: '622',
        hijriYear: 1,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Muâhât (kardeşlik)', en: 'The Brotherhood (Mu\'akhat)' },
        body: {
            tr: 'Peygamberimiz Mekke\'den göç eden muhâcirlerle Medineli ensârı ikişer ikişer kardeş ilan etti. Ensâr evini, bağını ve işini muhâcir kardeşiyle paylaştı; yurdunu bırakıp gelenler böylece yeni şehre tutundu.',
            en: 'The Prophet paired the emigrants from Mecca with the Medinan helpers (Ansar) as brothers. The Ansar shared their homes, orchards and work with them, and those who had left everything found their footing in the new city.',
        },
        tdv: 'muahat',
    },
    {
        id: 'medine-vesikasi',
        period: 'hijra',
        year: '622',
        hijriYear: 1,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Medine Vesikası', en: 'The Constitution of Medina' },
        body: {
            tr: 'Müslümanlar, Medine\'deki Arap kabileleri ve Yahudiler arasında hak ve sorumlulukları belirleyen yazılı bir antlaşma yapıldı. Şehir ortak savunulacak, anlaşmazlıklarda son söz Peygamberimize ait olacaktı.',
            en: 'A written agreement set out the rights and duties of the Muslims, the Arab tribes and the Jews of Medina. The city would be defended together, and disputes would be brought to the Prophet for the final word.',
        },
        tdv: 'medine-vesikasi',
    },

    // ── Medina ──────────────────────────────────────────────────────────────────
    {
        id: 'kible',
        period: 'medina',
        year: '624',
        hijriYear: 2,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Kıblenin Kâbe\'ye çevrilmesi', en: 'The qibla turns to the Kaaba' },
        body: {
            tr: 'Hicretten sonra on altı on yedi ay Kudüs\'e, Mescid-i Aksâ\'ya doğru namaz kılındı. Bakara sûresindeki âyetle kıble Kâbe\'ye çevrildi. Bu, ümmetin kendi kimliğini bulmasında önemli bir dönüm noktası oldu.',
            en: 'For sixteen or seventeen months after the Hijra the Muslims prayed toward al-Aqsa in Jerusalem. With a verse of Surah al-Baqara the qibla was turned to the Kaaba, a turning point in the community finding its own identity.',
        },
        tdv: 'kible',
    },
    {
        id: 'oruc',
        period: 'medina',
        year: '624',
        hijriYear: 2,
        hijriMonth: 8,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Ramazan orucunun farz kılınması', en: 'Fasting in Ramadan made obligatory' },
        body: {
            tr: 'Hicretin ikinci yılı Şaban ayında Ramazan orucu farz kılındı; aynı yıl fıtır sadakası da emredildi ve ilk Ramazan Bayramı kutlandı.',
            en: 'In Sha\'ban of the second year after the Hijra, fasting in Ramadan was made obligatory; the same year the fitr charity was ordained and the first Eid al-Fitr was kept.',
        },
        tdv: 'oruc',
    },
    {
        id: 'bedir',
        period: 'medina',
        year: '624',
        hijriYear: 2,
        hijriMonth: 9,
        hijriDay: 17,
        place: { tr: 'Bedir', en: 'Badr' },
        title: { tr: 'Bedir Gazvesi', en: 'The Battle of Badr' },
        body: {
            tr: 'Üç yüz küsur Müslüman, sayıca üç kat fazla Mekke ordusuyla Bedir kuyuları başında karşılaştı. 17 Ramazan\'da yapılan savaşı Müslümanlar kazandı; Ebû Cehil dahil Kureyş\'in pek çok ileri geleni öldü. Kur\'an bu günü "Furkan günü" diye anar.',
            en: 'Some three hundred Muslims met a Meccan army three times their number at the wells of Badr. The battle, on 17 Ramadan, was won by the Muslims; many leaders of Quraysh, Abu Jahl among them, were killed. The Quran calls it the Day of Criterion.',
        },
        tdv: 'bedir-gazvesi',
    },
    {
        id: 'uhud',
        period: 'medina',
        year: '625',
        hijriYear: 3,
        hijriMonth: 10,
        place: { tr: 'Uhud dağı', en: 'Mount Uhud' },
        title: { tr: 'Uhud Gazvesi', en: 'The Battle of Uhud' },
        body: {
            tr: 'Bedir\'in intikamını almak isteyen Kureyş, Medine\'nin kuzeyindeki Uhud\'a geldi. Başta üstün gelen Müslümanlar, okçuların tepedeki yerlerini bırakmasıyla arkadan kuşatıldı. Hz. Hamza dahil yetmiş kadar sahâbî şehid düştü, Peygamberimiz yaralandı.',
            en: 'Seeking revenge for Badr, Quraysh came to Uhud north of Medina. The Muslims had the upper hand until the archers left their post on the hill and the army was attacked from behind. About seventy Companions, Hamza among them, were martyred and the Prophet was wounded.',
        },
        tdv: 'uhud-gazvesi',
    },
    {
        id: 'hendek',
        period: 'medina',
        year: '627',
        hijriYear: 5,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Hendek Gazvesi', en: 'The Battle of the Trench' },
        body: {
            tr: 'Kureyş ve müttefikleri on bin kişilik bir orduyla Medine\'ye yürüdü. Selmân-ı Fârisî\'nin önerisiyle şehrin açık tarafına hendek kazıldı. Yaklaşık bir ay süren kuşatma, şiddetli bir fırtına ve müttefiklerin dağılmasıyla sona erdi.',
            en: 'Quraysh and their allies marched on Medina with ten thousand men. On Salman al-Farisi\'s advice a trench was dug along the open side of the city. The siege lasted about a month and ended with a violent storm and the allies falling apart.',
        },
        tdv: 'hendek-gazvesi',
    },
    {
        id: 'hudeybiye',
        period: 'medina',
        year: '628',
        hijriYear: 6,
        hijriMonth: 11,
        place: { tr: 'Hudeybiye', en: 'Hudaybiyya' },
        title: { tr: 'Hudeybiye Antlaşması', en: 'The Treaty of Hudaybiyya' },
        body: {
            tr: 'Umre için yola çıkan Peygamberimiz ve 1400 kadar sahâbî Mekke yakınında durduruldu. Görünüşte Müslümanların aleyhine maddeler taşıyan on yıllık bir barış imzalandı. Kur\'an bu antlaşmayı "apaçık bir fetih" diye müjdeledi; barış ortamında İslâm hızla yayıldı.',
            en: 'Setting out for the lesser pilgrimage, the Prophet and some 1,400 Companions were stopped near Mecca. A ten-year peace was signed whose terms seemed to favour Quraysh. The Quran called it "a clear victory", and in the peace that followed Islam spread fast.',
        },
        tdv: 'hudeybiye-antlasmasi',
    },
    {
        id: 'mektuplar',
        period: 'medina',
        year: '628',
        hijriYear: 7,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Hükümdarlara mektuplar', en: 'Letters to the rulers' },
        body: {
            tr: 'Hudeybiye\'den sonra Peygamberimiz Bizans İmparatoru Herakleios, İran Kisrâsı, Habeş Necâşîsi ve Mısır Mukavkısı gibi hükümdarlara elçilerle mektuplar gönderip onları İslâm\'a davet etti.',
            en: 'After Hudaybiyya the Prophet sent envoys with letters inviting rulers to Islam, among them the Byzantine emperor Heraclius, the Persian Khosrow, the Negus of Abyssinia and the Muqawqis of Egypt.',
        },
        tdv: 'muhammed',
    },
    {
        id: 'hayber',
        period: 'medina',
        year: '628',
        hijriYear: 7,
        place: { tr: 'Hayber', en: 'Khaybar' },
        title: { tr: 'Hayber\'in fethi', en: 'The conquest of Khaybar' },
        body: {
            tr: 'Medine\'ye karşı düşmanlarla iş birliği yapan Hayber\'deki kaleler kuşatılarak birer birer alındı. Halk topraklarında kalıp ürünün yarısını vermek şartıyla bırakıldı.',
            en: 'The forts of Khaybar, which had sided with Medina\'s enemies, were besieged and taken one by one. Its people were allowed to stay on their land in return for half of the harvest.',
        },
        tdv: 'hayber',
    },
    {
        id: 'umretul-kaza',
        period: 'medina',
        year: '629',
        hijriYear: 7,
        hijriMonth: 11,
        place: { tr: 'Mekke', en: 'Mecca' },
        title: { tr: 'Umretü\'l-kazâ', en: 'The Fulfilled Pilgrimage (Umrat al-Qada)' },
        body: {
            tr: 'Hudeybiye\'de verilen sözle bir yıl sonra Müslümanlar Mekke\'ye girip üç gün kaldı ve umrelerini yaptı. Hicretten sonra Mekke\'yi ilk kez görmek pek çok sahâbîyi duygulandırdı.',
            en: 'As agreed at Hudaybiyya, a year later the Muslims entered Mecca for three days and made their lesser pilgrimage. Seeing Mecca for the first time since the Hijra moved many of the Companions deeply.',
        },
        tdv: 'umretul-kaza',
    },
    {
        id: 'mute',
        period: 'medina',
        year: '629',
        hijriYear: 8,
        place: { tr: 'Mûte (Ürdün)', en: 'Mu\'ta (Jordan)' },
        title: { tr: 'Mûte Savaşı', en: 'The Battle of Mu\'ta' },
        body: {
            tr: 'Bir elçinin öldürülmesi üzerine üç bin kişilik ordu Bizans sınırına gönderildi. Komutanlar Zeyd b. Hârise, Ca‘fer b. Ebû Tâlib ve Abdullah b. Revâha sırayla şehid oldu; Hâlid b. Velîd orduyu geri çekerek kurtardı.',
            en: 'After an envoy was killed, an army of three thousand was sent to the Byzantine border. Its commanders Zayd ibn Haritha, Ja\'far ibn Abi Talib and Abdullah ibn Rawaha fell one after another; Khalid ibn al-Walid saved the army by drawing it back.',
        },
    },
    {
        id: 'fetih',
        period: 'medina',
        year: '630',
        hijriYear: 8,
        hijriMonth: 9,
        hijriDay: 20,
        place: { tr: 'Mekke', en: 'Mecca' },
        title: { tr: 'Mekke\'nin fethi', en: 'The conquest of Mecca' },
        body: {
            tr: 'Kureyş\'in müttefiklerinin Hudeybiye\'yi bozması üzerine on bin kişilik ordu Mekke\'ye yürüdü. Şehir neredeyse hiç savaşılmadan alındı. Peygamberimiz Kâbe\'yi putlardan temizledi ve yıllarca kendisine eziyet edenlere "Bugün size kınama yok" diyerek genel af ilan etti.',
            en: 'When allies of Quraysh broke the Treaty of Hudaybiyya, an army of ten thousand marched on Mecca. The city was taken almost without fighting. The Prophet cleared the Kaaba of idols and, to those who had persecuted him for years, declared a general amnesty: "No blame on you today."',
        },
        tdv: 'mekke',
    },
    {
        id: 'huneyn',
        period: 'medina',
        year: '630',
        hijriYear: 8,
        hijriMonth: 10,
        place: { tr: 'Huneyn vadisi', en: 'Valley of Hunayn' },
        title: { tr: 'Huneyn Gazvesi', en: 'The Battle of Hunayn' },
        body: {
            tr: 'Fetihten hemen sonra Hevâzin ve Sakîf kabileleri büyük bir ordu topladı. Sayılarına güvenen Müslümanlar pusuya düşüp önce dağıldı, Peygamberimizin etrafında toplanınca zafer kazandı. Kur\'an bu günün dersini Tevbe sûresinde anlatır.',
            en: 'Right after the conquest the Hawazin and Thaqif tribes raised a large army. Trusting their numbers, the Muslims were ambushed and scattered at first, then won once they rallied around the Prophet. The Quran draws the lesson of that day in Surah al-Tawba.',
        },
        tdv: 'huneyn-gazvesi',
    },
    {
        id: 'tebuk',
        period: 'medina',
        year: '630',
        hijriYear: 9,
        hijriMonth: 7,
        place: { tr: 'Tebük', en: 'Tabuk' },
        title: { tr: 'Tebük Seferi', en: 'The expedition to Tabuk' },
        body: {
            tr: 'Bizans\'ın saldırı hazırlığı haberi üzerine yakıcı sıcakta ve kıtlık zamanında otuz bin kişilik bir ordu kuzeye yola çıktı. Savaş olmadı; bölgedeki kabilelerle antlaşmalar yapıldı. Sefere katılmayanlar ve münafıklar Tevbe sûresinde anlatılır.',
            en: 'On news that Byzantium was preparing an attack, an army of thirty thousand set out north in fierce heat and a time of scarcity. There was no battle; treaties were made with the tribes of the region. Those who stayed behind and the hypocrites are spoken of in Surah al-Tawba.',
        },
        tdv: 'tebuk-gazvesi',
    },
    {
        id: 'vufud',
        period: 'medina',
        year: '630–631',
        hijriYear: 9,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Heyetler yılı', en: 'The Year of Delegations' },
        body: {
            tr: 'Mekke\'nin fethinden sonra Arap yarımadasının dört bir yanından kabile heyetleri Medine\'ye gelip İslâm\'ı kabul etti. Hicretin dokuzuncu yılı bu yüzden "Senetü\'l-vüfûd" (heyetler yılı) diye anılır.',
            en: 'After the conquest of Mecca, delegations from tribes across Arabia came to Medina and accepted Islam. The ninth year after the Hijra is therefore called the Year of Delegations.',
        },
    },
    {
        id: 'veda',
        period: 'medina',
        year: '632',
        hijriYear: 10,
        hijriMonth: 12,
        hijriDay: 9,
        place: { tr: 'Arafat', en: 'Arafat' },
        title: { tr: 'Vedâ Haccı ve Vedâ Hutbesi', en: 'The Farewell Pilgrimage and Sermon' },
        body: {
            tr: 'Peygamberimiz yüz bini aşkın Müslümanla ilk ve son haccını yaptı. Arefe günü Arafat\'ta okuduğu hutbede can, mal ve namusun dokunulmazlığını, kadın haklarını ve insanların eşitliğini vurguladı. "Bugün dininizi kemâle erdirdim" âyeti bu günlerde indi.',
            en: 'The Prophet made his first and only pilgrimage with more than a hundred thousand Muslims. In the sermon at Arafat on the day of Arafa he stressed the sanctity of life, property and honour, the rights of women and the equality of people. The verse "Today I have perfected your religion" came in those days.',
        },
        tdv: 'veda-hutbesi',
    },
    {
        id: 'vefat',
        period: 'medina',
        year: '632',
        hijriYear: 11,
        hijriMonth: 3,
        hijriDay: 12,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Vefatı', en: 'His passing' },
        body: {
            tr: 'Vedâ haccından dönüşte hastalanan Peygamberimiz, son günlerinde namazları Hz. Ebû Bekir\'e kıldırttı. Yaygın kabule göre 12 Rebîülevvel Pazartesi günü, altmış üç yaşında, Hz. Âişe\'nin odasında vefat etti ve oraya defnedildi.',
            en: 'Falling ill after the Farewell Pilgrimage, the Prophet had Abu Bakr lead the prayers in his last days. By the common account he died on Monday, 12 Rabi al-Awwal, at sixty-three, in Aisha\'s room, where he was buried.',
        },
        tdv: 'muhammed',
    },
];

/** Events marked on this Hijri day */
export const siyerEventsOn = (hijriMonth: number, hijriDay: number) =>
    SIYER_EVENTS.filter(event => event.hijriMonth === hijriMonth && event.hijriDay === hijriDay);
