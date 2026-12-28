import { LAPS } from '@/utils/tawafTracker';

/** Titles and meanings live in the locale files: umrahDuasScreen.stages.<id> and umrahDuasScreen.duas.<id> */
export interface UmrahDua {
    id: string;
    arabic: string;
    transliteration: string;
}

interface DuaStage {
    id: string;
    duas: UmrahDua[];
}

/**
 * The duas in the order an umrah meets them. The added ones, and the order, follow "Kutsal İklimde Dua"
 * (Bünyamin Erul, Ekrem Keleş; Diyanet İşleri Başkanlığı, 16th printing, 2020), where the lap duas are longer.
 */
export const UMRAH_DUAS: DuaStage[] = [
    {
        id: 'yol',
        duas: [
            {
                id: 'yol-1',
                arabic: 'رَبِّ أَدْخِلْنِي مُدْخَلَ صِدْقٍ وَأَخْرِجْنِي مُخْرَجَ صِدْقٍ وَاجْعَلْ لِي مِنْ لَدُنْكَ سُلْطَانًا نَصِيرًا، اللَّهُمَّ بِكَ أَسْتَعِينُ وَعَلَيْكَ أَتَوَكَّلُ',
                transliteration: 'Rabbi edhılnî mudhale sıdkın ve ahricnî muhrace sıdkın vec\'al lî min ledünke sultânen nasîrâ, Allâhumme bike esteînü ve aleyke etevekkel',
            },
            {
                id: 'yol-2',
                arabic: 'بِسْمِ اللَّهِ مَجْرَاهَا وَمُرْسَاهَا إِنَّ رَبِّي لَغَفُورٌ رَحِيمٌ، سُبْحَانَ الَّذِي سَخَّرَ لَنَا هَذَا وَمَا كُنَّا لَهُ مُقْرِنِينَ وَإِنَّا إِلَى رَبِّنَا لَمُنْقَلِبُونَ',
                transliteration: 'Bismillâhi mecrâhâ ve mursâhâ inne Rabbî le gafûrun rahîm, sübhânellezî sehhara lenâ hâzâ ve mâ künnâ lehû mukrinîn ve innâ ilâ Rabbinâ le munkalibûn',
            },
            {
                id: 'yol-3',
                arabic: 'اللَّهُمَّ هَوِّنْ عَلَيْنَا سَفَرَنَا هَذَا وَاطْوِ عَنَّا بُعْدَهُ، اللَّهُمَّ أَنْتَ الصَّاحِبُ فِي السَّفَرِ وَالْخَلِيفَةُ فِي الْأَهْلِ',
                transliteration: 'Allâhumme hevvin aleynâ seferanâ hâzâ vatvi annâ bu\'deh, Allâhumme ente\'s-sâhibu fi\'s-seferi ve\'l-halîfetü fi\'l-ehl',
            },
        ],
    },
    {
        id: 'ihram',
        duas: [
            {
                id: 'ihram-2',
                arabic: 'اللَّهُمَّ إِنِّي أُرِيدُ الْعُمْرَةَ فَيَسِّرْهَا لِي وَتَقَبَّلْهَا مِنِّي',
                transliteration: 'Allâhumme innî urîdu\'l-umrete fe yessir-hâ lî ve tekabbel-hâ minnî',
            },
            {
                id: 'ihram-1',
                arabic: 'لَبَّيْكَ اللَّهُمَّ لَبَّيْكَ، لَبَّيْكَ لَا شَرِيكَ لَكَ لَبَّيْكَ، إِنَّ الْحَمْدَ وَالنِّعْمَةَ لَكَ وَالْمُلْكَ، لَا شَرِيكَ لَكَ',
                transliteration: 'Lebbeyk Allâhumme lebbeyk, lebbeyk lâ şerîke leke lebbeyk, inne\'l-hamde ve\'n-ni\'mete leke ve\'l-mülk, lâ şerîke lek',
            },
            {
                id: 'ihram-4',
                arabic: 'اللَّهُ أَكْبَرُ اللَّهُ أَكْبَرُ، لَا إِلَهَ إِلَّا اللَّهُ وَاللَّهُ أَكْبَرُ، اللَّهُ أَكْبَرُ وَلِلَّهِ الْحَمْدُ',
                transliteration: 'Allâhu ekber Allâhu ekber, lâ ilâhe illallâhu vallâhu ekber, Allâhu ekber ve lillâhi\'l-hamd',
            },
            {
                id: 'ihram-5',
                arabic: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ كَمَا صَلَّيْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ إِنَّكَ حَمِيدٌ مَجِيدٌ، اللَّهُمَّ بَارِكْ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ كَمَا بَارَكْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ إِنَّكَ حَمِيدٌ مَجِيدٌ',
                transliteration: 'Allâhumme salli alâ Muhammedin ve alâ âli Muhammed, kemâ salleyte alâ İbrâhîme ve alâ âli İbrâhîm, inneke hamîdun mecîd. Allâhumme bârik alâ Muhammedin ve alâ âli Muhammed, kemâ bârekte alâ İbrâhîme ve alâ âli İbrâhîm, inneke hamîdun mecîd',
            },
        ],
    },
    {
        id: 'harem',
        duas: [
            {
                id: 'harem-4',
                arabic: 'اللَّهُمَّ هَذَا حَرَمُكَ وَأَمْنُكَ فَحَرِّمْنِي عَلَى النَّارِ، وَأَمِّنِّي مِنْ عَذَابِكَ يَوْمَ تَبْعَثُ عِبَادَكَ، وَاجْعَلْنِي مِنْ أَوْلِيَائِكَ وَأَهْلِ طَاعَتِكَ',
                transliteration: 'Allâhumme hâzâ haramüke ve emnüke fe harrimnî ale\'n-nâr, ve emminnî min azâbike yevme teb\'asü ibâdek, vec\'alnî min evliyâike ve ehli tâatik',
            },
            {
                id: 'harem-1',
                arabic: 'أَعُوذُ بِاللَّهِ الْعَظِيمِ وَبِوَجْهِهِ الْكَرِيمِ وَسُلْطَانِهِ الْقَدِيمِ مِنَ الشَّيْطَانِ الرَّجِيمِ بِسْمِ اللَّهِ وَالصَّلَاةُ وَالسَّلَامُ عَلَى رَسُولِ اللَّهِ اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ',
                transliteration: 'Eûzü billâhi\'l-azîm ve bi vechihil-kerîm ve sultânihil-kadîm mineş-şeytânir-racîm, bismillâhi vessalâtü vesselâmü alâ Resûlillâh, Allâhumme\'ftah lî ebvâbe rahmetik',
            },
            {
                id: 'harem-2',
                arabic: 'اللَّهُمَّ زِدْ هَذَا الْبَيْتَ تَشْرِيفًا وَتَعْظِيمًا وَتَكْرِيمًا وَمَهَابَةً وَزِدْ مَنْ شَرَّفَهُ وَكَرَّمَهُ مِمَّنْ حَجَّهُ أَوِ اعْتَمَرَهُ تَشْرِيفًا وَتَكْرِيمًا وَتَعْظِيمًا وَبِرًّا',
                transliteration: 'Allâhumme zid hâzel-beyte teşrîfen ve ta\'zîmen ve tekrîmen ve mehâbeten ve zid men şerrefehû ve kerremehû mimmen haccehû evi\'temerahu teşrîfen ve tekrîmen ve ta\'zîmen ve birren',
            },
            {
                id: 'harem-3',
                arabic: 'بِسْمِ اللَّهِ وَالصَّلَاةُ وَالسَّلَامُ عَلَى رَسُولِ اللَّهِ اللَّهُمَّ إِنِّي أَسْأَلُكَ مِنْ فَضْلِكَ',
                transliteration: 'Bismillâhi vessalâtü vesselâmü alâ Resûlillâh, Allâhumme innî es\'elüke min fadlik',
            },
        ],
    },
    {
        id: 'tawaf',
        duas: [
            {
                id: 'tawaf-6',
                arabic: 'اللَّهُمَّ إِنِّي أُرِيدُ طَوَافَ الْعُمْرَةِ فَيَسِّرْهُ لِي وَتَقَبَّلْهُ مِنِّي',
                transliteration: 'Allâhumme innî urîdu tavâfe\'l-umrati fe yessirhu lî ve tekabbelhu minnî',
            },
            {
                id: 'tawaf-1',
                arabic: 'بِسْمِ اللَّهِ وَاللَّهُ أَكْبَرُ اللَّهُمَّ إِيمَانًا بِكَ وَتَصْدِيقًا بِكِتَابِكَ وَوَفَاءً بِعَهْدِكَ وَاتِّبَاعًا لِسُنَّةِ نَبِيِّكَ مُحَمَّدٍ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ',
                transliteration: 'Bismillâhi vallâhu ekber, Allâhumme îmânen bike ve tasdîkan bi kitâbike ve vefâen bi ahdike vettibâan li sünneti nebiyyike Muhammedin sallallâhu aleyhi ve sellem',
            },
            {
                id: 'tawaf-2',
                arabic: 'بِسْمِ اللَّهِ وَاللَّهُ أَكْبَرُ',
                transliteration: 'Bismillâhi vallâhu ekber',
            },
            {
                id: 'lap-1',
                arabic: 'رَبَّنَا تَقَبَّلْ مِنَّا إِنَّكَ أَنْتَ السَّمِيعُ الْعَلِيمُ، رَبَّنَا وَاجْعَلْنَا مُسْلِمَيْنِ لَكَ وَمِنْ ذُرِّيَّتِنَا أُمَّةً مُسْلِمَةً لَكَ وَأَرِنَا مَنَاسِكَنَا وَتُبْ عَلَيْنَا إِنَّكَ أَنْتَ التَّوَّابُ الرَّحِيمُ',
                transliteration: 'Rabbenâ tekabbel minnâ inneke ente\'s-semîu\'l-alîm, Rabbenâ vec\'alnâ müslimeyni leke ve min zürriyyetinâ ümmeten müslimeten lek, ve erinâ menâsikenâ ve tüb aleynâ inneke ente\'t-tevvâbu\'r-rahîm',
            },
            {
                id: 'lap-2',
                arabic: 'اللَّهُمَّ إِنَّ هَذَا الْبَيْتَ بَيْتُكَ وَالْحَرَمَ حَرَمُكَ وَالْأَمْنَ أَمْنُكَ وَالْعَبْدَ عَبْدُكَ وَأَنَا عَبْدُكَ وَابْنُ عَبْدِكَ، وَهَذَا مَقَامُ الْعَائِذِ بِكَ مِنَ النَّارِ، اللَّهُمَّ حَبِّبْ إِلَيْنَا الْإِيمَانَ وَزَيِّنْهُ فِي قُلُوبِنَا وَكَرِّهْ إِلَيْنَا الْكُفْرَ وَالْفُسُوقَ وَالْعِصْيَانَ وَاجْعَلْنَا مِنَ الرَّاشِدِينَ',
                transliteration: 'Allâhumme inne hâze\'l-beyte beytük, ve\'l-harame haramük, ve\'l-emne emnük, ve\'l-abde abdük, ve ene abdüke vebnü abdik, ve hâzâ makâmü\'l-âizi bike mine\'n-nâr. Allâhumme habbib ileyne\'l-îmâne ve zeyyinhü fî kulûbinâ ve kerrih ileyne\'l-küfra ve\'l-fusûka ve\'l-isyân, vec\'alnâ mine\'r-râşidîn',
            },
            {
                id: 'lap-3',
                arabic: 'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ خَلَقْتَنِي وَأَنَا عَبْدُكَ وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ وَأَبُوءُ لَكَ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ',
                transliteration: 'Allâhumme ente Rabbî lâ ilâhe illâ ente halaktenî ve ene abdüke ve ene alâ ahdike ve va\'dike mesteta\'tü, eûzü bike min şerri mâ sana\'tü, ebûü leke bi ni\'metike aleyye ve ebûü leke bi zenbî fağfir lî fe innehû lâ yağfiru\'z-zünûbe illâ ent',
            },
            {
                id: 'lap-4',
                arabic: 'رَبَّنَا لَا تُؤَاخِذْنَا إِنْ نَسِينَا أَوْ أَخْطَأْنَا، رَبَّنَا وَلَا تَحْمِلْ عَلَيْنَا إِصْرًا كَمَا حَمَلْتَهُ عَلَى الَّذِينَ مِنْ قَبْلِنَا، رَبَّنَا وَلَا تُحَمِّلْنَا مَا لَا طَاقَةَ لَنَا بِهِ، وَاعْفُ عَنَّا وَاغْفِرْ لَنَا وَارْحَمْنَا، أَنْتَ مَوْلَانَا فَانْصُرْنَا عَلَى الْقَوْمِ الْكَافِرِينَ',
                transliteration: 'Rabbenâ lâ tüâhiznâ in nesînâ ev ahta\'nâ, Rabbenâ ve lâ tahmil aleynâ ısran kemâ hameltehû alellezîne min kablinâ, Rabbenâ ve lâ tühammilnâ mâ lâ tâkate lenâ bih, va\'fü annâ vağfir lenâ verhamnâ, ente mevlânâ fensurnâ ale\'l-kavmi\'l-kâfirîn',
            },
            {
                id: 'lap-5',
                arabic: 'رَبَّنَا هَبْ لَنَا مِنْ أَزْوَاجِنَا وَذُرِّيَّاتِنَا قُرَّةَ أَعْيُنٍ وَاجْعَلْنَا لِلْمُتَّقِينَ إِمَامًا، اللَّهُمَّ أَظِلَّنِي تَحْتَ ظِلِّ عَرْشِكَ يَوْمَ لَا ظِلَّ إِلَّا ظِلُّكَ وَلَا بَاقِيَ إِلَّا وَجْهُكَ',
                transliteration: 'Rabbenâ heb lenâ min ezvâcinâ ve zürriyyâtinâ kurrate a\'yunin vec\'alnâ li\'l-müttekîne imâmâ, Allâhumme ezıllenî tahte zılli arşike yevme lâ zılle illâ zıllük ve lâ bâkiye illâ vechük',
            },
            {
                id: 'lap-6',
                arabic: 'رَبَّنَا آتِنَا مِنْ لَدُنْكَ رَحْمَةً وَهَيِّئْ لَنَا مِنْ أَمْرِنَا رَشَدًا، رَبَّنَا اغْفِرْ لَنَا وَلِإِخْوَانِنَا الَّذِينَ سَبَقُونَا بِالْإِيمَانِ وَلَا تَجْعَلْ فِي قُلُوبِنَا غِلًّا لِلَّذِينَ آمَنُوا رَبَّنَا إِنَّكَ رَءُوفٌ رَحِيمٌ',
                transliteration: 'Rabbenâ âtinâ min ledünke rahmeten ve heyyi\' lenâ min emrinâ raşedâ, Rabbenağfir lenâ ve li ihvâninellezîne sebekûnâ bi\'l-îmâni ve lâ tec\'al fî kulûbinâ gıllen lillezîne âmenû Rabbenâ inneke raûfun rahîm',
            },
            {
                id: 'lap-7',
                arabic: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْهُدَى وَالتُّقَى وَالْعَفَافَ وَالْغِنَى، اللَّهُمَّ اغْفِرْ لِي جَمِيعَ مَا مَضَى مِنْ ذَنْبِي، وَاعْصِمْنِي فِيمَا بَقِيَ مِنْ عُمْرِي، وَارْزُقْنِي عَمَلًا زَاكِيًا تَرْضَى بِهِ عَنِّي',
                transliteration: 'Allâhumme innî es\'elüke\'l-hüdâ ve\'t-tükâ ve\'l-afâfe ve\'l-gınâ, Allâhummağfir lî cemîa mâ medâ min zenbî, va\'sımnî fîmâ bakıye min umrî, verzuknî amelen zâkiyen terdâ bihî annî',
            },
            {
                id: 'tawaf-4',
                arabic: 'سُبْحَانَ اللَّهِ وَالْحَمْدُ لِلَّهِ وَلَا إِلَهَ إِلَّا اللَّهُ وَاللَّهُ أَكْبَرُ وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ',
                transliteration: 'Subhânallâhi velhamdülillâhi ve lâ ilâhe illallâhu vallâhu ekber ve lâ havle ve lâ kuvvete illâ billâh',
            },
            {
                id: 'tawaf-3',
                arabic: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ',
                transliteration: 'Rabbenâ âtinâ fi\'d-dunyâ haseneten ve fi\'l-âhirati haseneten ve kınâ azâben-nâr',
            },
            {
                id: 'tawaf-5',
                arabic: 'اللَّهُمَّ تَقَبَّلْ مِنِّي وَأَعِنِّي عَلَى طَاعَتِكَ',
                transliteration: 'Allâhumme tekabbel minnî ve a\'innî alâ tâatik',
            },
        ],
    },
    {
        id: 'makam',
        duas: [
            {
                id: 'makam-1',
                arabic: 'رَبِّ اجْعَلْنِي مُقِيمَ الصَّلَاةِ وَمِنْ ذُرِّيَّتِي رَبَّنَا وَتَقَبَّلْ دُعَاءِ رَبَّنَا اغْفِرْ لِي وَلِوَالِدَيَّ وَلِلْمُؤْمِنِينَ يَوْمَ يَقُومُ الْحِسَابُ',
                transliteration: 'Rabbi\'c-alnî mukîmes-salâti ve min zurriyyetî rabbenâ ve tekabbel duâ, rabbenağfir lî ve li vâlideyye ve lil-mü\'minîne yevme yekûmul-hisâb',
            },
            {
                id: 'makam-2',
                arabic: 'اللَّهُمَّ لَا تَدَعْ لَنَا فِي مَقَامِنَا هَذَا ذَنْبًا إِلَّا غَفَرْتَهُ، وَلَا هَمًّا إِلَّا فَرَّجْتَهُ، وَلَا كَرْبًا إِلَّا نَفَّسْتَهُ، وَلَا دَيْنًا إِلَّا قَضَيْتَهُ، وَلَا مَرِيضًا إِلَّا شَفَيْتَهُ، وَلَا مَيِّتًا إِلَّا رَحِمْتَهُ',
                transliteration: 'Allâhumme lâ teda\' lenâ fî makâminâ hâzâ zenben illâ gaferteh, ve lâ hemmen illâ ferracteh, ve lâ kerben illâ neffesteh, ve lâ deynen illâ kadayteh, ve lâ marîdan illâ şefeyteh, ve lâ meyyiten illâ rahimteh',
            },
            {
                id: 'zemzem-1',
                arabic: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا وَرِزْقًا وَاسِعًا وَشِفَاءً مِنْ كُلِّ دَاءٍ',
                transliteration: 'Allâhumme innî es\'eluke ılmen nâfi\'an ve rizkan vâsi\'an ve şifâen min kulli dâ',
            },
            {
                id: 'multezem-1',
                arabic: 'اللَّهُمَّ إِنِّي عَبْدُكَ وَابْنُ عَبْدِكَ وَابْنُ أَمَتِكَ حَمَلْتَنِي عَلَى مَا سَخَّرْتَ لِي مِنْ خَلْقِكَ وَسَيَّرْتَنِي فِي بِلَادِكَ حَتَّى بَلَّغْتَنِي بِنِعْمَتِكَ إِلَى بَيْتِكَ',
                transliteration: 'Allâhumme innî abduke vebnu abdike vebnu emetike hamelteni alâ mâ sehharte lî min halkıke ve seyyerteni fî bilâdike hattâ belleğtenî bi ni\'metike ilâ beytik',
            },
        ],
    },
    {
        id: 'say',
        duas: [
            {
                id: 'say-5',
                arabic: 'اللَّهُمَّ إِنِّي أُرِيدُ سَعْيَ الْعُمْرَةِ فَيَسِّرْهُ لِي وَتَقَبَّلْهُ مِنِّي',
                transliteration: 'Allâhumme innî urîdu sa\'ye\'l-umrati fe yessirhu lî ve tekabbelhu minnî',
            },
            {
                id: 'say-1',
                arabic: 'إِنَّ الصَّفَا وَالْمَرْوَةَ مِنْ شَعَائِرِ اللَّهِ فَمَنْ حَجَّ الْبَيْتَ أَوِ اعْتَمَرَ فَلَا جُنَاحَ عَلَيْهِ أَنْ يَطَّوَّفَ بِهِمَا',
                transliteration: 'İnnes-Safâ vel-Mervete min şeâirillâh, fe men haccel-beyte evi\'temere fe lâ cunâhe aleyhi en yettavvefe bihimâ',
            },
            {
                id: 'say-2',
                arabic: 'اللَّهُ أَكْبَرُ اللَّهُ أَكْبَرُ اللَّهُ أَكْبَرُ وَلِلَّهِ الْحَمْدُ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ يُحْيِي وَيُمِيتُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
                transliteration: 'Allâhu ekber Allâhu ekber Allâhu ekber ve lillâhi\'l-hamd, lâ ilâhe illallâhu vahdehû lâ şerîke leh, lehu\'l-mülkü ve lehu\'l-hamdü yuhyî ve yumîtü ve hüve alâ külli şey\'in kadîr',
            },
            {
                id: 'say-6',
                arabic: 'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ، أَنْجَزَ وَعْدَهُ وَنَصَرَ عَبْدَهُ وَهَزَمَ الْأَحْزَابَ وَحْدَهُ، لَا إِلَهَ إِلَّا اللَّهُ وَلَا نَعْبُدُ إِلَّا إِيَّاهُ مُخْلِصِينَ لَهُ الدِّينَ وَلَوْ كَرِهَ الْكَافِرُونَ',
                transliteration: 'Lâ ilâhe illallâhu vahdeh, enceze va\'deh ve nasara abdeh ve hezeme\'l-ahzâbe vahdeh, lâ ilâhe illallâhu ve lâ na\'büdü illâ iyyâhu muhlisîne lehü\'d-dîne ve lev kerihe\'l-kâfirûn',
            },
            {
                id: 'say-3',
                arabic: 'رَبِّ اغْفِرْ وَارْحَمْ إِنَّكَ أَنْتَ الْأَعَزُّ الْأَكْرَمُ',
                transliteration: 'Rabbi\'ğfir verham inneke ente\'l-a\'azzü\'l-ekrem',
            },
            {
                id: 'say-4',
                arabic: 'رَبِّ اغْفِرْ وَارْحَمْ وَتَجَاوَزْ عَمَّا تَعْلَمُ إِنَّكَ أَنْتَ الْأَعَزُّ الْأَكْرَمُ',
                transliteration: 'Rabbi\'ğfir verham ve tecâvez ammâ ta\'lem inneke ente\'l-a\'azzü\'l-ekrem',
            },
            {
                id: 'say-7',
                arabic: 'اللَّهُمَّ يَا مُقَلِّبَ الْقُلُوبِ ثَبِّتْ قَلْبِي عَلَى دِينِكَ، اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ',
                transliteration: 'Allâhumme yâ mukallibe\'l-kulûb, sebbit kalbî alâ dînik, Allâhumme eınnî alâ zikrike ve şükrike ve hüsni ibâdetik',
            },
        ],
    },
    {
        id: 'haircut',
        duas: [
            {
                id: 'ihram-3',
                arabic: 'الْحَمْدُ لِلَّهِ الَّذِي قَضَى عَنِّي نُسُكِي',
                transliteration: 'Elhamdü lillâhillezî kadâ annî nusukî',
            },
            {
                id: 'ihram-6',
                arabic: 'اللَّهُمَّ زِدْنَا إِيمَانًا وَيَقِينًا وَتَوْفِيقًا وَعَوْنًا، وَاغْفِرْ لَنَا وَلِآبَائِنَا وَأُمَّهَاتِنَا وَالْمُسْلِمِينَ أَجْمَعِينَ',
                transliteration: 'Allâhumme zidnâ îmânen ve yakînen ve tevfîkan ve avnâ, vağfir lenâ ve li âbâinâ ve ümmehâtinâ ve\'l-müslimîne ecmaîn',
            },
        ],
    },
    {
        id: 'veda',
        duas: [
            {
                id: 'veda-1',
                arabic: 'اللَّهُمَّ فَأَصْحِبْنِي الْعَافِيَةَ فِي بَدَنِي وَالْعِصْمَةَ فِي دِينِي، وَأَحْسِنْ مُنْقَلَبِي، وَارْزُقْنِي طَاعَتَكَ مَا أَبْقَيْتَنِي، وَاجْمَعْ لِي خَيْرَيِ الْآخِرَةِ وَالدُّنْيَا، إِنَّكَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
                transliteration: 'Allâhumme fe eshıbni\'l-âfiyete fî bedenî ve\'l-ısmete fî dînî, ve ahsin münkalebî, verzuknî tâateke mâ ebkaytenî, vecma\' lî hayrayi\'l-âhirati ve\'d-dünyâ, inneke alâ külli şey\'in kadîr',
            },
            {
                id: 'veda-2',
                arabic: 'اللَّهُمَّ رَحْمَتَكَ أَرْجُو فَلَا تَكِلْنِي إِلَى نَفْسِي طَرْفَةَ عَيْنٍ، وَأَصْلِحْ لِي شَأْنِي كُلَّهُ، لَا إِلَهَ إِلَّا أَنْتَ',
                transliteration: 'Allâhumme rahmeteke ercû fe lâ tekilnî ilâ nefsî tarfete ayn, ve aslih lî şe\'nî külleh, lâ ilâhe illâ ent',
            },
        ],
    },
    {
        id: 'medina',
        duas: [
            {
                id: 'medina-1',
                arabic: 'اللَّهُمَّ افْتَحْ عَلَيَّ أَبْوَابَ رَحْمَتِكَ، وَارْزُقْنِي مَا رَزَقْتَهُ أَوْلِيَاءَكَ وَأَهْلَ طَاعَتِكَ، وَاغْفِرْ لِي وَارْحَمْنِي يَا خَيْرَ مَسْؤُولٍ',
                transliteration: 'Allâhummeftah aleyye ebvâbe rahmetik, verzuknî mâ razaktehû evliyâeke ve ehle tâatik, vağfir lî verhamnî yâ hayra mes\'ûl',
            },
            {
                id: 'medina-2',
                arabic: 'بِسْمِ اللَّهِ وَعَلَى مِلَّةِ رَسُولِ اللَّهِ، رَبِّ أَدْخِلْنِي مُدْخَلَ صِدْقٍ وَأَخْرِجْنِي مُخْرَجَ صِدْقٍ وَاجْعَلْ لِي مِنْ لَدُنْكَ سُلْطَانًا نَصِيرًا، اللَّهُمَّ اغْفِرْ لِي ذُنُوبِي وَافْتَحْ لِي أَبْوَابَ رَحْمَتِكَ',
                transliteration: 'Bismillâhi ve alâ milleti Resûlillâh, Rabbi edhılnî mudhale sıdkın ve ahricnî muhrace sıdkın vec\'al lî min ledünke sultânen nasîrâ, Allâhummağfir lî zünûbî veftah lî ebvâbe rahmetik',
            },
            {
                id: 'medina-3',
                arabic: 'الصَّلَاةُ وَالسَّلَامُ عَلَيْكَ يَا رَسُولَ اللَّهِ، الصَّلَاةُ وَالسَّلَامُ عَلَيْكَ يَا حَبِيبَ اللَّهِ، الصَّلَاةُ وَالسَّلَامُ عَلَيْكَ يَا رَحْمَةً لِلْعَالَمِينَ، الصَّلَاةُ وَالسَّلَامُ عَلَيْكَ يَا سَيِّدَ الْمُرْسَلِينَ، الصَّلَاةُ وَالسَّلَامُ عَلَيْكَ يَا خَاتَمَ النَّبِيِّينَ، الصَّلَاةُ وَالسَّلَامُ عَلَيْكَ أَيُّهَا النَّبِيُّ وَرَحْمَةُ اللَّهِ وَبَرَكَاتُهُ',
                transliteration: 'es-Salâtü ve\'s-selâmü aleyke yâ Resûlallâh, es-salâtü ve\'s-selâmü aleyke yâ Habîballâh, es-salâtü ve\'s-selâmü aleyke yâ rahmeten li\'l-âlemîn, es-salâtü ve\'s-selâmü aleyke yâ seyyide\'l-mürselîn, es-salâtü ve\'s-selâmü aleyke yâ hâteme\'n-nebiyyîn, es-salâtü ve\'s-selâmü aleyke eyyühe\'n-nebiyyü ve rahmetullâhi ve berakâtüh',
            },
            {
                id: 'medina-4',
                arabic: 'السَّلَامُ عَلَيْكَ يَا أَبَا بَكْرٍ الصِّدِّيقَ، السَّلَامُ عَلَيْكَ يَا خَلِيفَةَ رَسُولِ اللَّهِ، السَّلَامُ عَلَيْكَ يَا صَاحِبَ رَسُولِ اللَّهِ وَأَنِيسَهُ فِي الْغَارِ، جَزَاكَ اللَّهُ عَنَّا أَفْضَلَ الْجَزَاءِ',
                transliteration: 'es-Selâmü aleyke yâ Ebâ Bekrini\'s-Sıddîk, es-selâmü aleyke yâ halîfete Resûlillâh, es-selâmü aleyke yâ sâhibe Resûlillâhi ve enîsehû fi\'l-gâr, cezâkallâhu annâ efdale\'l-cezâ',
            },
            {
                id: 'medina-5',
                arabic: 'السَّلَامُ عَلَيْكَ يَا أَمِيرَ الْمُؤْمِنِينَ عُمَرَ الْفَارُوقَ، السَّلَامُ عَلَيْكَ يَا مُظْهِرَ الْإِسْلَامِ، السَّلَامُ عَلَيْكَ يَا مُكَسِّرَ الْأَصْنَامِ، جَزَاكَ اللَّهُ عَنَّا أَفْضَلَ الْجَزَاءِ',
                transliteration: 'es-Selâmü aleyke yâ emîra\'l-mü\'minîne Umera\'l-Fârûk, es-selâmü aleyke yâ muzhira\'l-İslâm, es-selâmü aleyke yâ mükessira\'l-asnâm, cezâkallâhu annâ efdale\'l-cezâ',
            },
            {
                id: 'medina-6',
                arabic: 'السَّلَامُ عَلَيْكُمْ دَارَ قَوْمٍ مُؤْمِنِينَ وَإِنَّا إِنْ شَاءَ اللَّهُ بِكُمْ لَاحِقُونَ، أَنْتُمْ سَلَفُنَا وَنَحْنُ بِالْإِثْرِ، يَغْفِرُ اللَّهُ لَنَا وَلَكُمْ وَيَرْحَمُ اللَّهُ الْمُسْتَقْدِمِينَ مِنْكُمْ وَالْمُسْتَأْخِرِينَ، نَسْأَلُ اللَّهَ لَنَا وَلَكُمُ الْعَافِيَةَ',
                transliteration: 'es-Selâmü aleyküm dâra kavmin mü\'minîn, ve innâ inşâallâhu biküm lâhikûn, entüm selefünâ ve nahnü bi\'l-isr, yağfirullâhu lenâ ve leküm ve yerhamullâhu\'l-müstakdimîne minküm ve\'l-müste\'hırîn, nes\'elullâhe lenâ ve lekümü\'l-âfiyeh',
            },
            {
                id: 'medina-7',
                arabic: 'اللَّهُمَّ لَا تَجْعَلْ هَذَا آخِرَ الْعَهْدِ بِحَرَمِ رَسُولِكَ، وَيَسِّرْ لِي الْعَوْدَ إِلَى الْحَرَمَيْنِ سَبِيلًا سَهْلَةً بِمَنِّكَ وَفَضْلِكَ، وَارْزُقْنِي الْعَفْوَ وَالْعَافِيَةَ فِي الدُّنْيَا وَالْآخِرَةِ، وَرُدَّنَا سَالِمِينَ غَانِمِينَ إِلَى أَوْطَانِنَا آمِنِينَ',
                transliteration: 'Allâhumme lâ tec\'al hâzâ âhira\'l-ahdi bi harami Resûlik, ve yessir liye\'l-avde ile\'l-harameyni sebîlen sehleten bi mennike ve fadlik, verzukni\'l-afve ve\'l-âfiyete fi\'d-dünyâ ve\'l-âhırah, ve ruddenâ sâlimîne gânimîne ilâ evtâninâ âminîn',
            },
        ],
    },
    {
        id: 'genel',
        duas: [
            {
                id: 'genel-1',
                arabic: 'رَبَّنَا ظَلَمْنَا أَنْفُسَنَا وَإِنْ لَمْ تَغْفِرْ لَنَا وَتَرْحَمْنَا لَنَكُونَنَّ مِنَ الْخَاسِرِينَ',
                transliteration: 'Rabbenâ zalemnâ enfüsenâ ve illem tağfir lenâ ve terhamnâ lenekûnenne minel-hâsirîn',
            },
            {
                id: 'genel-2',
                arabic: 'رَبَّنَا تَقَّبَّلْ مِنَّا إِنَّكَ أَنْتَ السَّمِيعُ الْعَلِيمُ',
                transliteration: 'Rabbenâ tekabbel minnâ inneke entes-semî\'ul-alîm',
            },
            {
                id: 'genel-3',
                arabic: 'رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا وَهَبْ لَنَا مِنْ لَدُنْكَ رَحْمَةً إِنَّكَ أَنْتَ الْوَهَّابُ',
                transliteration: 'Rabbenâ lâ tüziğ kulûbenâ ba\'de iz hedeyte-nâ ve heb lenâ min ledünke rahmeten inneke ente\'l-vehhâb',
            },
            {
                id: 'genel-4',
                arabic: 'رَبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا',
                transliteration: 'Rabbi\'rhamhumâ kemâ rabbeyânî sağîrâ',
            },
            {
                id: 'genel-5',
                arabic: 'رَبَّنَا أَفْرِغْ عَلَيْنَا صَبْرًا وَتَوَفَّنَا مُسْلِمِينَ',
                transliteration: 'Rabbenâ efriğ aleynâ sabran ve teveffenâ müslimîn',
            },
        ],
    },
];

const DUAS_BY_ID = new Map(UMRAH_DUAS.flatMap(stage => stage.duas).map(dua => [dua.id, dua]));

/** What is read on one lap of the tawaf (1 to 7), in walking order: from the Black Stone to the Yemeni corner. */
export const tawafLapDuas = (lap: number): UmrahDua[] =>
    [
        ...(lap === 1 ? ['tawaf-6', 'tawaf-1'] : ['tawaf-2']),
        `lap-${lap}`,
        'tawaf-4',
        'tawaf-3',
        ...(lap === LAPS ? ['tawaf-5'] : []),
    ].map(id => DUAS_BY_ID.get(id)!);
