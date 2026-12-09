/**
 * The Prophet's life as a timeline, with what led up to it and the era of the four caliphs after it: our own short texts, written for the app, each pointing to the TDV İslâm
 * Ansiklopedisi article that covers it. Dates follow the widely used reckoning; where the sources disagree the text
 * says so. A Hijri month and day is given only where it is well known and commonly marked, so the Hijri calendar can
 * show the event on that day.
 */

export type SiyerPeriod = 'origins' | 'beforeProphethood' | 'mecca' | 'hijra' | 'medina' | 'caliphs';

export const SIYER_PERIODS: SiyerPeriod[] = ['origins', 'beforeProphethood', 'mecca', 'hijra', 'medina', 'caliphs'];

export interface SiyerEvent {
    id: string;
    period: SiyerPeriod;
    /** Gregorian year, or a span like "610–613"; none for the ancient past */
    year?: string;
    /** The year is approximate */
    approx?: boolean;
    /** Hijri year from the Hijra on (1 = the year of the Hijra) */
    hijriYear?: number;
    /** A Hijri month (1–12), and the day when it is commonly marked */
    hijriMonth?: number;
    hijriDay?: number;
    place: { tr: string; en: string };
    /** Where it is drawn on the map */
    at: SiyerPlaceId;
    /** A journey's stops in order, drawn as a line on the map */
    route?: SiyerPlaceId[];
    title: { tr: string; en: string };
    body: { tr: string; en: string };
    /** Slug of the TDV İslâm Ansiklopedisi article; the article on the Prophet otherwise */
    tdv?: string;
}

/** Where an event happened, for the map: a point, how close the map comes when it shows it alone, and its name */
export interface SiyerPlace {
    lat: number;
    lng: number;
    zoom: number;
    name: { tr: string; en: string };
    /** A region rather than a spot: the map shows it but draws no marker */
    area?: boolean;
}

const PLACES = {
    mecca: { lat: 21.4225, lng: 39.8262, zoom: 12, name: { tr: 'Mekke', en: 'Mecca' } },
    kaaba: { lat: 21.4225, lng: 39.8262, zoom: 15, name: { tr: 'Kâbe', en: 'The Kaaba' } },
    hira: { lat: 21.4576, lng: 39.8613, zoom: 13, name: { tr: 'Hira mağarası', en: 'Cave of Hira' } },
    arqam: { lat: 21.4232, lng: 39.8282, zoom: 15, name: { tr: 'Dârülerkam', en: 'House of al-Arqam' } },
    safa: { lat: 21.4221, lng: 39.8274, zoom: 15, name: { tr: 'Safâ tepesi', en: 'Mount Safa' } },
    shib: { lat: 21.4250, lng: 39.8312, zoom: 15, name: { tr: 'Şi‘b-i Ebû Tâlib', en: 'Shi‘b Abi Talib' } },
    aqaba: { lat: 21.4207, lng: 39.8731, zoom: 13, name: { tr: 'Akabe (Mina)', en: 'Aqaba (Mina)' } },
    sawr: { lat: 21.3775, lng: 39.8506, zoom: 12, name: { tr: 'Sevr mağarası', en: 'Cave of Thawr' } },
    arafat: { lat: 21.3549, lng: 39.9842, zoom: 12, name: { tr: 'Arafat', en: 'Arafat' } },
    medina: { lat: 24.4672, lng: 39.6111, zoom: 12, name: { tr: 'Medine', en: 'Medina' } },
    quba: { lat: 24.4393, lng: 39.6172, zoom: 13, name: { tr: 'Kubâ', en: 'Quba' } },
    uhud: { lat: 24.5035, lng: 39.6142, zoom: 13, name: { tr: 'Uhud dağı', en: 'Mount Uhud' } },
    badr: { lat: 23.7781, lng: 38.7906, zoom: 10, name: { tr: 'Bedir', en: 'Badr' } },
    hudaybiyya: { lat: 21.4440, lng: 39.6260, zoom: 10, name: { tr: 'Hudeybiye', en: 'Hudaybiyya' } },
    khaybar: { lat: 25.6969, lng: 39.2920, zoom: 10, name: { tr: 'Hayber', en: 'Khaybar' } },
    taif: { lat: 21.2703, lng: 40.4158, zoom: 10, name: { tr: 'Tâif', en: 'Ta’if' } },
    hunayn: { lat: 21.5200, lng: 40.0500, zoom: 10, name: { tr: 'Huneyn vadisi', en: 'Valley of Hunayn' } },
    baniSad: { lat: 21.0000, lng: 40.6000, zoom: 8, name: { tr: 'Benî Sa‘d yurdu', en: 'Land of the Banu Sa‘d' } },
    abwa: { lat: 23.0700, lng: 38.9200, zoom: 9, name: { tr: 'Ebvâ', en: 'al-Abwa' } },
    tabuk: { lat: 28.3835, lng: 36.5662, zoom: 9, name: { tr: 'Tebük', en: 'Tabuk' } },
    mutah: { lat: 31.0880, lng: 35.6940, zoom: 9, name: { tr: 'Mûte', en: 'Mu’tah' } },
    busra: { lat: 32.5180, lng: 36.4820, zoom: 9, name: { tr: 'Busrâ', en: 'Bosra' } },
    damascus: { lat: 33.5130, lng: 36.2920, zoom: 9, name: { tr: 'Şam', en: 'Damascus' } },
    yemen: { lat: 15.3690, lng: 44.1910, zoom: 7, name: { tr: 'Yemen', en: 'Yemen' } },
    abyssinia: { lat: 14.1211, lng: 38.7239, zoom: 7, name: { tr: 'Habeşistan', en: 'Abyssinia' } },
    jerusalem: { lat: 31.7780, lng: 35.2354, zoom: 12, name: { tr: 'Kudüs', en: 'Jerusalem' } },
    yarmouk: { lat: 32.8000, lng: 35.9500, zoom: 9, name: { tr: 'Yermük', en: 'Yarmouk' } },
    qadisiyya: { lat: 31.7500, lng: 44.4500, zoom: 9, name: { tr: 'Kādisiye', en: 'Qadisiyyah' } },
    egypt: { lat: 30.0060, lng: 31.2330, zoom: 8, name: { tr: 'Mısır (Fustat)', en: 'Egypt (Fustat)' } },
    basra: { lat: 30.5085, lng: 47.7804, zoom: 9, name: { tr: 'Basra', en: 'Basra' } },
    siffin: { lat: 35.9500, lng: 38.9800, zoom: 9, name: { tr: 'Sıffîn', en: 'Siffin' } },
    kufa: { lat: 32.0346, lng: 44.4017, zoom: 10, name: { tr: 'Kûfe', en: 'Kufa' } },
    karbala: { lat: 32.6160, lng: 44.0244, zoom: 10, name: { tr: 'Kerbelâ', en: 'Karbala' } },
    arabia: { lat: 23.5, lng: 44.5, zoom: 5, name: { tr: 'Arap yarımadası', en: 'The Arabian Peninsula' }, area: true },
} satisfies Record<string, SiyerPlace>;

export type SiyerPlaceId = keyof typeof PLACES;
export const SIYER_PLACES: Record<SiyerPlaceId, SiyerPlace> = PLACES;

export const TDV_BASE_URL = 'https://islamansiklopedisi.org.tr/';
export const tdvUrl = (event: SiyerEvent) => `${TDV_BASE_URL}${event.tdv ?? 'muhammed'}`;

export const SIYER_EVENTS: SiyerEvent[] = [
    // ── Before: Mecca and Quraysh ───────────────────────────────────────────────
    {
        id: 'kabe-insa',
        period: 'origins',
        at: 'mecca',
        place: { tr: 'Mekke', en: 'Mecca' },
        title: { tr: 'Hz. İbrâhim, Hâcer ve İsmâil; Kâbe\'nin inşası', en: 'Abraham, Hagar and Ishmael; the building of the Kaaba' },
        body: {
            tr: 'Hz. İbrâhim, eşi Hâcer\'i ve oğlu İsmâil\'i Allah\'ın emriyle ıssız Mekke vadisine bıraktı. Su arayan Hâcer\'in Safâ ile Merve arasında koşması sa‘yin, bulunan Zemzem suyu da şehrin başlangıcı oldu. Hz. İbrâhim ile İsmâil daha sonra Kâbe\'yi birlikte inşa etti. Peygamberimizin soyu Hz. İsmâil\'e dayanır.',
            en: 'By God\'s command Abraham left his wife Hagar and son Ishmael in the barren valley of Mecca. Hagar running between Safa and Marwa in search of water became the sa\'y of pilgrimage, and the spring of Zamzam the beginning of the town. Abraham and Ishmael later built the Kaaba together. The Prophet\'s lineage goes back to Ishmael.',
        },
        tdv: 'kabe',
    },
    {
        id: 'kusay',
        period: 'origins',
        at: 'mecca',
        year: '450',
        approx: true,
        place: { tr: 'Mekke', en: 'Mecca' },
        title: { tr: 'Kusay b. Kilâb ve Kureyş', en: 'Qusayy ibn Kilab and Quraysh' },
        body: {
            tr: 'Peygamberimizin dördüncü kuşaktan dedesi Kusay, dağınık Kureyş kollarını bir araya getirip Mekke\'nin yönetimini Huzâa kabilesinden aldı. Kâbe\'nin anahtarını, hacılara su ve yemek verme görevlerini ve şehrin meclisi Dârünnedve\'yi kurdu. Kureyş bu tarihten sonra Mekke\'nin efendisi oldu.',
            en: 'Qusayy, the Prophet\'s ancestor four generations back, gathered the scattered clans of Quraysh and took Mecca\'s rule from the Khuza\'a tribe. He established the keys of the Kaaba, the duties of giving pilgrims water and food, and the town council, Dar al-Nadwa. From then on Quraysh were masters of Mecca.',
        },
        tdv: 'kusay-b-kilab',
    },
    {
        id: 'hasim',
        period: 'origins',
        at: 'mecca',
        route: ['yemen', 'mecca', 'damascus'],
        year: '500',
        approx: true,
        place: { tr: 'Mekke – Şam – Yemen', en: 'Mecca – Syria – Yemen' },
        title: { tr: 'Hâşim ve iki kervan', en: 'Hashim and the two caravans' },
        body: {
            tr: 'Peygamberimizin büyük dedesi Hâşim, çevre ülkelerle antlaşmalar yaparak kışın Yemen\'e, yazın Şam\'a giden ticaret kervanlarını düzenledi. Kureyş sûresi bu "kış ve yaz yolculuğunu" hatırlatır. Hâşimoğulları adını ondan alır.',
            en: 'Hashim, the Prophet\'s great-grandfather, made agreements with neighbouring lands and organised the trade caravans to Yemen in winter and Syria in summer. Surah Quraysh recalls this "journey of winter and summer". The Banu Hashim take their name from him.',
        },
        tdv: 'hasim-b-abdumenaf',
    },
    {
        id: 'zemzem',
        period: 'origins',
        at: 'mecca',
        year: '540',
        approx: true,
        place: { tr: 'Mekke', en: 'Mecca' },
        title: { tr: 'Abdülmuttalib Zemzem\'i yeniden açar', en: 'Abd al-Muttalib uncovers Zamzam' },
        body: {
            tr: 'Zemzem kuyusu yüzyıllar içinde kapanmış ve yeri unutulmuştu. Peygamberimizin dedesi Abdülmuttalib, gördüğü rüya üzerine kuyuyu yeniden kazıp ortaya çıkardı. Hacılara su verme görevi bundan sonra onun ailesinde kaldı.',
            en: 'Over the centuries the well of Zamzam had been filled in and its place forgotten. After a dream, Abd al-Muttalib, the Prophet\'s grandfather, dug it out again. The duty of giving pilgrims water stayed with his family from then on.',
        },
        tdv: 'zemzem',
    },
    {
        id: 'cahiliye',
        period: 'origins',
        at: 'arabia',
        year: '500–610',
        place: { tr: 'Arap yarımadası', en: 'Arabia' },
        title: { tr: 'Câhiliye Arabistanı', en: 'Arabia in the Jahiliyya' },
        body: {
            tr: 'Peygamberimizden önceki dönemde Kâbe\'nin çevresi putlarla doluydu; kabileler arası kan davaları, kız çocuklarının diri diri gömülmesi ve zayıfın ezilmesi yaygındı. Ukâz gibi panayırlarda şiir ve ticaret canlıydı. Putlara tapmayıp Hz. İbrâhim\'in tek Allah inancını arayan "hanîfler" de vardı.',
            en: 'Before the Prophet the Kaaba was surrounded by idols; blood feuds between tribes, the burying alive of baby girls and the crushing of the weak were common. Poetry and trade flourished at fairs such as Ukaz. There were also the hanifs, who refused the idols and sought Abraham\'s faith in the One God.',
        },
        tdv: 'cahiliye',
    },
    {
        id: 'abdullah',
        period: 'origins',
        at: 'medina',
        route: ['mecca', 'medina'],
        year: '570',
        place: { tr: 'Mekke – Medine', en: 'Mecca – Medina' },
        title: { tr: 'Abdullah ile Âmine', en: 'Abdullah and Amina' },
        body: {
            tr: 'Abdülmuttalib\'in oğlu Abdullah, Benî Zühre\'den Vehb\'in kızı Âmine ile evlendi. Evliliklerinden kısa süre sonra ticaret için gittiği Şam dönüşünde Medine\'de hastalanıp vefat etti ve orada defnedildi. Oğlunu hiç göremedi.',
            en: 'Abdullah, son of Abd al-Muttalib, married Amina, daughter of Wahb of the Banu Zuhra. Soon after the marriage, returning from a trading journey to Syria, he fell ill and died in Medina, where he was buried. He never saw his son.',
        },
        tdv: 'amine',
    },

    // ── Before prophethood ──────────────────────────────────────────────────────
    {
        id: 'fil',
        period: 'beforeProphethood',
        at: 'mecca',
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
        at: 'mecca',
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
        at: 'baniSad',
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
        at: 'abwa',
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
        at: 'mecca',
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
        at: 'busra',
        route: ['mecca', 'busra'],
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
        at: 'mecca',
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
        at: 'mecca',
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
        at: 'kaaba',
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
        at: 'hira',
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
        at: 'arqam',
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
        at: 'safa',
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
        at: 'abyssinia',
        route: ['mecca', 'abyssinia'],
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
        at: 'mecca',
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
        at: 'shib',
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
        at: 'mecca',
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
        at: 'taif',
        route: ['mecca', 'taif'],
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
        at: 'jerusalem',
        route: ['mecca', 'jerusalem'],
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
        at: 'aqaba',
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
        at: 'aqaba',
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
        at: 'sawr',
        route: ['mecca', 'sawr', 'quba', 'medina'],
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
        at: 'quba',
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
        at: 'medina',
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
        at: 'medina',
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
        at: 'medina',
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
        at: 'medina',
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
        at: 'medina',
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
        at: 'badr',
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
        at: 'uhud',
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
        at: 'medina',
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
        at: 'hudaybiyya',
        route: ['medina', 'hudaybiyya'],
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
        at: 'medina',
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
        at: 'khaybar',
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
        at: 'mecca',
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
        at: 'mutah',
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
        at: 'mecca',
        route: ['medina', 'mecca'],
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
        at: 'hunayn',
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
        at: 'tabuk',
        route: ['medina', 'tabuk'],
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
        at: 'medina',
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
        at: 'arafat',
        route: ['medina', 'mecca', 'arafat'],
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
        at: 'medina',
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

    // ── After: the Rightly Guided Caliphs ───────────────────────────────────────
    {
        id: 'sakife',
        period: 'caliphs',
        at: 'medina',
        year: '632',
        hijriYear: 11,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Sakîfe ve Hz. Ebû Bekir\'in halifeliği', en: 'The Saqifa and Abu Bakr\'s caliphate' },
        body: {
            tr: 'Peygamberimizin vefatı üzerine ensâr Benî Sâide\'nin gölgeliğinde (Sakîfe) toplandı; muhâcirlerle yapılan tartışmanın sonunda Hz. Ebû Bekir halife seçildi. Ertesi gün mescidde genel biat yapıldı. Ümmet, Peygamberinden sonra ilk kez kendi yönetimini seçmişti.',
            en: 'When the Prophet died, the Ansar gathered under the roof of the Banu Sa\'ida (the Saqifa); after a debate with the emigrants, Abu Bakr was chosen as caliph. The next day the people pledged allegiance in the mosque. For the first time the community chose its own leadership after its Prophet.',
        },
        tdv: 'sakifetu-beni-saide',
    },
    {
        id: 'fatima',
        period: 'caliphs',
        at: 'medina',
        year: '632',
        hijriYear: 11,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Hz. Fâtıma\'nın vefatı', en: 'Fatima passes away' },
        body: {
            tr: 'Peygamberimizin kızı ve Hz. Ali\'nin eşi Hz. Fâtıma, babasının vefatından yaklaşık altı ay sonra genç yaşta vefat etti. Peygamberimiz ona hastalığında, ailesinden kendisine ilk kavuşacak kişinin o olacağını söylemişti.',
            en: 'Fatima, the Prophet\'s daughter and Ali\'s wife, died young, about six months after her father. In his illness the Prophet had told her she would be the first of his family to join him.',
        },
        tdv: 'fatima',
    },
    {
        id: 'ridde',
        period: 'caliphs',
        at: 'arabia',
        year: '632–633',
        hijriYear: 11,
        place: { tr: 'Arap yarımadası', en: 'Arabia' },
        title: { tr: 'Ridde savaşları', en: 'The Ridda wars' },
        body: {
            tr: 'Vefatın ardından bazı kabileler zekâtı vermeyi reddetti, bazıları da Müseylimetü\'l-kezzâb gibi sahte peygamberlerin peşine düştü. Hz. Ebû Bekir kararlı davranarak ordular gönderdi; en çetin çarpışma Yemâme\'de oldu. Bir yıl içinde yarımadanın birliği yeniden sağlandı.',
            en: 'After the Prophet\'s death some tribes refused to pay zakat and others followed false prophets such as Musaylima. Abu Bakr sent armies with resolve; the hardest battle was at Yamama. Within a year the unity of Arabia was restored.',
        },
        tdv: 'ridde',
    },
    {
        id: 'cem',
        period: 'caliphs',
        at: 'medina',
        year: '633',
        hijriYear: 12,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Kur\'an\'ın tek mushafta toplanması', en: 'The Quran gathered into one volume' },
        body: {
            tr: 'Yemâme\'de pek çok hâfızın şehid düşmesi üzerine Hz. Ömer\'in önerisiyle Hz. Ebû Bekir, Kur\'an\'ın yazılı parçalarını bir araya getirme işini vahiy kâtibi Zeyd b. Sâbit\'e verdi. Her âyet hem yazılı hem ezber şahitlerle doğrulanarak tek bir mushafta toplandı.',
            en: 'After many who knew the Quran by heart fell at Yamama, Abu Bakr, at Umar\'s urging, gave Zayd ibn Thabit, the scribe of revelation, the task of gathering the written pieces of the Quran. Every verse was confirmed by written and memorised witnesses and collected into one volume.',
        },
        tdv: 'mushaf',
    },
    {
        id: 'omer-halife',
        period: 'caliphs',
        at: 'medina',
        year: '634',
        hijriYear: 13,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Hz. Ebû Bekir\'in vefatı, Hz. Ömer\'in halifeliği', en: 'Abu Bakr dies; Umar becomes caliph' },
        body: {
            tr: 'Yaklaşık iki yıl süren halifeliğinin sonunda Hz. Ebû Bekir, ileri gelenlere danışarak Hz. Ömer\'i yerine önerdi ve vefat etti; Peygamberimizin yanına defnedildi. Adaletiyle anılan Hz. Ömer döneminde devlet teşkilatı kuruldu ve fetihler genişledi.',
            en: 'After a caliphate of about two years, Abu Bakr, having consulted the leading Companions, named Umar to succeed him and died; he was buried beside the Prophet. Under Umar, remembered for his justice, the institutions of the state were built and the conquests widened.',
        },
        tdv: 'ebu-bekir',
    },
    {
        id: 'yermuk',
        period: 'caliphs',
        at: 'yarmouk',
        year: '636',
        hijriYear: 15,
        place: { tr: 'Yermük (Suriye)', en: 'Yarmuk (Syria)' },
        title: { tr: 'Yermük Savaşı', en: 'The Battle of Yarmuk' },
        body: {
            tr: 'Hâlid b. Velîd ve Ebû Ubeyde komutasındaki ordu Yermük vadisinde büyük bir Bizans ordusunu yendi. Suriye ve Filistin bu zaferle Müslümanlara açıldı.',
            en: 'An army under Khalid ibn al-Walid and Abu Ubayda defeated a large Byzantine force in the Yarmuk valley. Syria and Palestine were opened to the Muslims by this victory.',
        },
        tdv: 'yermuk-savasi',
    },
    {
        id: 'kadisiye',
        period: 'caliphs',
        at: 'qadisiyya',
        year: '636',
        hijriYear: 15,
        place: { tr: 'Kādisiye (Irak)', en: 'Qadisiyya (Iraq)' },
        title: { tr: 'Kādisiye Savaşı', en: 'The Battle of Qadisiyya' },
        body: {
            tr: 'Sa‘d b. Ebû Vakkās komutasındaki ordu Irak\'ta Sâsânî İran ordusunu yendi. Ardından başkent Medâin alındı ve İran\'ın kapıları açıldı.',
            en: 'An army under Sa\'d ibn Abi Waqqas defeated the Sasanian Persian army in Iraq. The capital, Ctesiphon, fell soon after and the way into Persia opened.',
        },
        tdv: 'kadisiye-savasi',
    },
    {
        id: 'kudus',
        period: 'caliphs',
        at: 'jerusalem',
        year: '638',
        hijriYear: 16,
        place: { tr: 'Kudüs', en: 'Jerusalem' },
        title: { tr: 'Kudüs\'ün teslim alınması', en: 'Jerusalem surrenders' },
        body: {
            tr: 'Kuşatılan Kudüs\'ün halkı şehri ancak halifeye teslim edeceklerini bildirdi. Hz. Ömer Medine\'den gelip şehri barışla teslim aldı ve Hristiyan halka canlarının, kiliselerinin ve inançlarının güvencede olduğunu bildiren bir eman verdi.',
            en: 'Besieged, the people of Jerusalem said they would surrender only to the caliph. Umar came from Medina, took the city in peace, and gave its Christian people a covenant guaranteeing their lives, their churches and their faith.',
        },
        tdv: 'kudus',
    },
    {
        id: 'hicri-takvim',
        period: 'caliphs',
        at: 'medina',
        year: '638',
        hijriYear: 17,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Hicrî takvimin başlatılması', en: 'The Hijri calendar begins' },
        body: {
            tr: 'Yazışmalarda tarih karışıklığı yaşanınca Hz. Ömer sahâbîlerle istişare etti. Hz. Ali\'nin önerisiyle hicret yılı takvimin başlangıcı kabul edildi; yıl Muharrem ayıyla başlatıldı. Bugün kullandığımız Hicrî takvim böyle doğdu.',
            en: 'When dates in official letters caused confusion, Umar consulted the Companions. On Ali\'s suggestion the year of the Hijra was taken as the start of the calendar, with the year beginning in Muharram. This is the Hijri calendar still in use.',
        },
        tdv: 'takvim',
    },
    {
        id: 'misir',
        period: 'caliphs',
        at: 'egypt',
        year: '641',
        hijriYear: 20,
        place: { tr: 'Mısır', en: 'Egypt' },
        title: { tr: 'Mısır\'ın fethi', en: 'The conquest of Egypt' },
        body: {
            tr: 'Amr b. Âs komutasındaki ordu Bizans yönetimindeki Mısır\'ı aldı; İskenderiye antlaşmayla teslim oldu. Nil kıyısında kurulan Fustât, bölgenin yeni merkezi oldu.',
            en: 'An army under Amr ibn al-As took Byzantine Egypt, and Alexandria surrendered by treaty. Fustat, founded on the Nile, became the new centre of the region.',
        },
        tdv: 'misir',
    },
    {
        id: 'osman-halife',
        period: 'caliphs',
        at: 'medina',
        year: '644',
        hijriYear: 23,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Hz. Ömer\'in şehâdeti, Hz. Osman\'ın halifeliği', en: 'Umar is killed; Uthman becomes caliph' },
        body: {
            tr: 'Hz. Ömer sabah namazında Ebû Lü\'lü\'e adlı bir köle tarafından hançerlendi. Ölmeden önce halifeyi seçmek üzere altı kişilik bir şûra belirledi; şûra Hz. Osman\'ı seçti.',
            en: 'Umar was stabbed during the dawn prayer by a slave named Abu Lu\'lu\'a. Before he died he named a council of six to choose the caliph, and the council chose Uthman.',
        },
        tdv: 'omer',
    },
    {
        id: 'mushaf-istinsah',
        period: 'caliphs',
        at: 'medina',
        year: '650',
        approx: true,
        hijriYear: 30,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Mushafların çoğaltılması', en: 'Copies of the Quran sent out' },
        body: {
            tr: 'Uzak bölgelerde Kur\'an okuyuşunda farklılıklar duyulunca Hz. Osman, Hz. Ebû Bekir döneminde toplanan mushafı esas alarak nüshalar çoğalttırdı ve bunları büyük şehirlere gönderdi. Bugün okunan Kur\'an bu nüshalara dayanır.',
            en: 'When differences in reciting the Quran were heard in distant lands, Uthman had copies made from the volume gathered under Abu Bakr and sent them to the great cities. The Quran read today rests on these copies.',
        },
        tdv: 'mushaf',
    },
    {
        id: 'ali-halife',
        period: 'caliphs',
        at: 'medina',
        year: '656',
        hijriYear: 35,
        place: { tr: 'Medine', en: 'Medina' },
        title: { tr: 'Hz. Osman\'ın şehâdeti, Hz. Ali\'nin halifeliği', en: 'Uthman is killed; Ali becomes caliph' },
        body: {
            tr: 'Valilere yönelik şikâyetlerle başlayan kargaşa büyüdü; isyancılar Medine\'de Hz. Osman\'ın evini kuşatıp onu Kur\'an okurken şehid etti. Ardından Hz. Ali halife seçildi. Bu olay, ümmet içindeki ilk büyük ayrılığın (fitne) başlangıcı oldu.',
            en: 'Unrest that began with complaints against governors grew; rebels besieged Uthman\'s house in Medina and killed him as he read the Quran. Ali was then chosen as caliph. The killing began the first great division within the community, the Fitna.',
        },
        tdv: 'osman',
    },
    {
        id: 'cemel',
        period: 'caliphs',
        at: 'basra',
        year: '656',
        hijriYear: 36,
        place: { tr: 'Basra', en: 'Basra' },
        title: { tr: 'Cemel Vak‘ası', en: 'The Battle of the Camel' },
        body: {
            tr: 'Hz. Osman\'ın katillerinden hemen hesap sorulmasını isteyen Hz. Âişe, Talha ve Zübeyr ile Hz. Ali\'nin ordusu Basra yakınında karşı karşıya geldi. Uzlaşma aranırken çatışma çıktı; savaş adını Hz. Âişe\'nin bindiği deveden alır. Sahâbîler arasındaki bu acı olay büyük bir pişmanlıkla anılmıştır.',
            en: 'Aisha, Talha and Zubayr, who wanted Uthman\'s killers punished at once, met Ali\'s army near Basra. Fighting broke out while a settlement was being sought; the battle is named after the camel Aisha rode. This painful clash between Companions has been remembered with deep regret.',
        },
        tdv: 'cemel-vakasi',
    },
    {
        id: 'siffin',
        period: 'caliphs',
        at: 'siffin',
        year: '657',
        hijriYear: 37,
        place: { tr: 'Sıffîn (Fırat kıyısı)', en: 'Siffin (on the Euphrates)' },
        title: { tr: 'Sıffîn Savaşı ve tahkim', en: 'Siffin and the arbitration' },
        body: {
            tr: 'Şam valisi Muâviye, Hz. Osman\'ın kanının dökülmesini gerekçe göstererek Hz. Ali\'ye biat etmedi ve iki ordu Sıffîn\'de karşılaştı. Mushafların mızraklara takılmasıyla savaş durdu ve hakem yoluna gidildi. Tahkimi kabul etmeyen bir grup Hz. Ali\'den ayrıldı; bunlara Hâricîler denildi.',
            en: 'Mu\'awiya, governor of Syria, refused allegiance to Ali over the blood of Uthman, and the two armies met at Siffin. The fighting stopped when copies of the Quran were raised on spears, and the matter went to arbitration. A group that rejected the arbitration broke from Ali; they were called the Kharijites.',
        },
        tdv: 'siffin-savasi',
    },
    {
        id: 'hasan',
        period: 'caliphs',
        at: 'kufa',
        year: '661',
        hijriYear: 40,
        place: { tr: 'Kûfe', en: 'Kufa' },
        title: { tr: 'Hz. Ali\'nin şehâdeti ve Hz. Hasan\'ın barışı', en: 'Ali is killed; Hasan makes peace' },
        body: {
            tr: 'Hz. Ali, Ramazan ayında Kûfe\'de sabah namazına giderken bir Hâricî tarafından yaralanıp şehid edildi. Yerine geçen oğlu Hz. Hasan, kan dökülmesini önlemek için birkaç ay sonra yönetimi Muâviye\'ye bıraktı. Böylece Hulefâ-yi Râşidîn dönemi sona erdi; Peygamberimizin "Bu oğlum iki büyük topluluğun arasını bulacak" sözü hatırlandı.',
            en: 'In Ramadan, on his way to the dawn prayer in Kufa, Ali was struck down by a Kharijite and died. His son Hasan, who succeeded him, handed the rule to Mu\'awiya a few months later to stop the bloodshed. So ended the era of the Rightly Guided Caliphs, and people recalled the Prophet\'s words that this son of his would make peace between two great parties.',
        },
        tdv: 'hasan',
    },
    {
        id: 'kerbela',
        period: 'caliphs',
        at: 'karbala',
        route: ['medina', 'mecca', 'karbala'],
        year: '680',
        hijriYear: 61,
        hijriMonth: 1,
        hijriDay: 10,
        place: { tr: 'Kerbelâ (Irak)', en: 'Karbala (Iraq)' },
        title: { tr: 'Kerbelâ ve Hz. Hüseyin\'in şehâdeti', en: 'Karbala and the martyrdom of Husayn' },
        body: {
            tr: 'Muâviye\'nin ölümünden sonra oğlu Yezîd\'e biat etmeyen Peygamberimizin torunu Hz. Hüseyin, Kûfelilerin davetiyle yola çıktı. Kerbelâ\'da Yezîd\'in ordusu tarafından kuşatıldı ve 10 Muharrem\'de (Âşûrâ) ailesinden ve yakınlarından birçok kişiyle birlikte şehid edildi. Bu olay bütün Müslümanların hafızasında derin bir yara olarak kaldı.',
            en: 'After Mu\'awiya\'s death, Husayn, the Prophet\'s grandson, refused allegiance to his son Yazid and set out at the invitation of the people of Kufa. At Karbala he was surrounded by Yazid\'s army and on 10 Muharram (Ashura) was killed with many of his family and companions. The event remains a deep wound in the memory of all Muslims.',
        },
        tdv: 'kerbela',
    },
];

/** Events marked on this Hijri day */
export const siyerEventsOn = (hijriMonth: number, hijriDay: number) =>
    SIYER_EVENTS.filter(event => event.hijriMonth === hijriMonth && event.hijriDay === hijriDay);

/** The first and last Gregorian year a period's events cover, e.g. "610–622"; empty when none has a year. */
export const siyerPeriodSpan = (period: SiyerPeriod) => {
    const years = SIYER_EVENTS.filter(event => event.period === period && event.year)
        .flatMap(event => event.year!.split('–').map(Number));
    if (years.length === 0) return '';
    const first = Math.min(...years);
    const last = Math.max(...years);
    return first === last ? `${first}` : `${first}–${last}`;
};
