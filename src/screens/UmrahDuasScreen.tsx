import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { ArabicText } from '@/components/ArabicText';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, SPACING, Theme, RADIUS } from '@/theme';

interface UmrahDuasScreenProps {
    onNavigate: () => void;
    navigation: any;
}

/** Titles and meanings live in the locale files: umrahDuasScreen.categories.<id> and umrahDuasScreen.duas.<id> */
interface DuaCategory {
    id: string;
    duas: {
        id: string;
        arabic: string;
        transliteration: string;
    }[];
}

// Authentic umrah prayers from Islamic sources
const UMRAH_DUAS: DuaCategory[] = [
    {
        id: 'ihram',
        duas: [
            {
                id: 'ihram-1',
                arabic: 'لَبَّيْكَ اللَّهُمَّ لَبَّيْكَ، لَبَّيْكَ لَا شَرِيكَ لَكَ لَبَّيْكَ، إِنَّ الْحَمْدَ وَالنِّعْمَةَ لَكَ وَالْمُلْكَ، لَا شَرِيكَ لَكَ',
                transliteration: 'Lebbeyk Allâhumme lebbeyk, lebbeyk lâ şerîke leke lebbeyk, inne\'l-hamde ve\'n-ni\'mete leke ve\'l-mülk, lâ şerîke lek',
            },
            {
                id: 'ihram-2',
                arabic: 'اللَّهُمَّ إِنِّي أُرِيدُ الْعُمْرَةَ فَيَسِّرْهَا لِي وَتَقَبَّلْهَا مِنِّي',
                transliteration: 'Allâhumme innî urîdu\'l-umrete fe yessir-hâ lî ve tekabbel-hâ minnî',
            },
            {
                id: 'ihram-3',
                arabic: 'الْحَمْدُ لِلَّهِ الَّذِي قَضَى عَنِّي نُسُكِي',
                transliteration: 'Elhamdü lillâhillezî kadâ annî nusukî',
            },
        ],
    },
    {
        id: 'tawaf',
        duas: [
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
                id: 'tawaf-3',
                arabic: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ',
                transliteration: 'Rabbenâ âtinâ fi\'d-dunyâ haseneten ve fi\'l-âhirati haseneten ve kınâ azâben-nâr',
            },
            {
                id: 'tawaf-4',
                arabic: 'سُبْحَانَ اللَّهِ وَالْحَمْدُ لِلَّهِ وَلَا إِلَهَ إِلَّا اللَّهُ وَاللَّهُ أَكْبَرُ وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ',
                transliteration: 'Subhânallâhi velhamdülillâhi ve lâ ilâhe illallâhu vallâhu ekber ve lâ havle ve lâ kuvvete illâ billâh',
            },
            {
                id: 'tawaf-5',
                arabic: 'اللَّهُمَّ تَقَبَّلْ مِنِّي وَأَعِنِّي عَلَى طَاعَتِكَ',
                transliteration: 'Allâhumme tekabbel minnî ve a\'innî alâ tâatik',
            },
        ],
    },
    {
        id: 'say',
        duas: [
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
                id: 'say-3',
                arabic: 'رَبِّ اغْفِرْ وَارْحَمْ إِنَّكَ أَنْتَ الْأَعَزُّ الْأَكْرَمُ',
                transliteration: 'Rabbi\'ğfir verham inneke ente\'l-a\'azzü\'l-ekrem',
            },
            {
                id: 'say-4',
                arabic: 'رَبِّ اغْفِرْ وَارْحَمْ وَتَجَاوَزْ عَمَّا تَعْلَمُ إِنَّكَ أَنْتَ الْأَعَزُّ الْأَكْرَمُ',
                transliteration: 'Rabbi\'ğfir verham ve tecâvez ammâ ta\'lem inneke ente\'l-a\'azzü\'l-ekrem',
            },
        ],
    },
    {
        id: 'harem',
        duas: [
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
        id: 'dua-makam',
        duas: [
            {
                id: 'makam-1',
                arabic: 'رَبِّ اجْعَلْنِي مُقِيمَ الصَّلَاةِ وَمِنْ ذُرِّيَّتِي رَبَّنَا وَتَقَبَّلْ دُعَاءِ رَبَّنَا اغْفِرْ لِي وَلِوَالِدَيَّ وَلِلْمُؤْمِنِينَ يَوْمَ يَقُومُ الْحِسَابُ',
                transliteration: 'Rabbi\'c-alnî mukîmes-salâti ve min zurriyyetî rabbenâ ve tekabbel duâ, rabbenağfir lî ve li vâlideyye ve lil-mü\'minîne yevme yekûmul-hisâb',
            },
        ],
    },
    {
        id: 'zemzem',
        duas: [
            {
                id: 'zemzem-1',
                arabic: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا وَرِزْقًا وَاسِعًا وَشِفَاءً مِنْ كُلِّ دَاءٍ',
                transliteration: 'Allâhumme innî es\'eluke ılmen nâfi\'an ve rizkan vâsi\'an ve şifâen min kulli dâ',
            },
        ],
    },
    {
        id: 'multezem',
        duas: [
            {
                id: 'multezem-1',
                arabic: 'اللَّهُمَّ إِنِّي عَبْدُكَ وَابْنُ عَبْدِكَ وَابْنُ أَمَتِكَ حَمَلْتَنِي عَلَى مَا سَخَّرْتَ لِي مِنْ خَلْقِكَ وَسَيَّرْتَنِي فِي بِلَادِكَ حَتَّى بَلَّغْتَنِي بِنِعْمَتِكَ إِلَى بَيْتِكَ',
                transliteration: 'Allâhumme innî abduke vebnu abdike vebnu emetike hamelteni alâ mâ sehharte lî min halkıke ve seyyerteni fî bilâdike hattâ belleğtenî bi ni\'metike ilâ beytik',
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

export const UmrahDuasScreen: React.FC<UmrahDuasScreenProps> = ({ onNavigate, navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
    const [expandedDua, setExpandedDua] = useState<string | null>(null);

    const toggleCategory = (categoryId: string) => {
        setExpandedCategory(expandedCategory === categoryId ? null : categoryId);
    };

    const toggleDua = (duaId: string) => {
        setExpandedDua(expandedDua === duaId ? null : duaId);
    };

    const styles = useThemedStyles(createStyles);

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.umrahDuas')}
                showBackButton={true}
                onBackPress={onNavigate}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView style={common.content}>
                {UMRAH_DUAS.map(category => (
                    <View key={category.id} style={common.mbMd}>
                        <TouchableOpacity
                            style={[common.sectionCardCompact, common.rowBetween]}
                            onPress={() => toggleCategory(category.id)}
                            accessibilityRole="button"
                            accessibilityState={{ expanded: expandedCategory === category.id }}
                        >
                            <View style={[common.row, common.flex1]}>
                                <Text style={styles.categoryTitle}>
                                    {t(`umrahDuasScreen.categories.${category.id}`)}
                                </Text>
                                <Text style={common.smallText}>
                                    ({category.duas.length})
                                </Text>
                            </View>
                            {expandedCategory === category.id
                                ? <ChevronDown size={20} color={theme.textSecondary} />
                                : <ChevronRight size={20} color={theme.textSecondary} />}
                        </TouchableOpacity>

                        {expandedCategory === category.id && (
                            <View style={styles.duasContainer}>
                                {category.duas.map(dua => (
                                    <View key={dua.id} style={styles.duaItem}>
                                        <TouchableOpacity
                                            style={[common.rowBetween, common.pMd, common.gapSm]}
                                            onPress={() => toggleDua(dua.id)}
                                            accessibilityRole="button"
                                            accessibilityState={{ expanded: expandedDua === dua.id }}
                                        >
                                            <Text style={[common.textAccent, common.flex1]}>
                                                {t(`umrahDuasScreen.duas.${dua.id}.title`)}
                                            </Text>
                                            {expandedDua === dua.id
                                                ? <ChevronUp size={18} color={theme.textSecondary} />
                                                : <ChevronDown size={18} color={theme.textSecondary} />}
                                        </TouchableOpacity>

                                        {expandedDua === dua.id && (
                                            <View style={styles.duaContent}>
                                                <View style={common.mbMd}>
                                                    <Text style={[common.sectionLabel, common.mbXs]}>
                                                        {t('umrahDuasScreen.arabicLabel')}
                                                    </Text>
                                                    <ArabicText style={styles.arabicText}>
                                                        {dua.arabic}
                                                    </ArabicText>
                                                </View>

                                                <View style={common.mbMd}>
                                                    <Text style={[common.sectionLabel, common.mbXs]}>
                                                        {t('umrahDuasScreen.transliterationLabel')}
                                                    </Text>
                                                    <Text style={styles.transliterationText}>
                                                        {dua.transliteration}
                                                    </Text>
                                                </View>

                                                <View style={common.mbMd}>
                                                    <Text style={[common.sectionLabel, common.mbXs]}>
                                                        {t('umrahDuasScreen.meaningLabel')}
                                                    </Text>
                                                    <Text style={styles.meaningText}>
                                                        {t(`umrahDuasScreen.duas.${dua.id}.meaning`)}
                                                    </Text>
                                                </View>
                                            </View>
                                        )}
                                    </View>
                                ))}
                            </View>
                        )}
                    </View>
                ))}
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme) => {
    return StyleSheet.create({
    categoryTitle: {
        fontSize: FONT_SIZES.large,
        fontWeight: 'bold',
        flexShrink: 1,
        marginRight: SPACING.xs,
        color: theme.text,
    },
    duasContainer: {
        marginTop: SPACING.sm,
        borderRadius: RADIUS.md,
        overflow: 'hidden',
        backgroundColor: theme.surface,
    },
    duaItem: {
        borderBottomWidth: 1,
        borderBottomColor: theme.border,
    },
    duaContent: {
        padding: SPACING.md,
        paddingTop: 0,
    },
    // In the user's Arabic font; tall line height so the harakat are not clipped
    arabicText: {
        fontSize: FONT_SIZES.xlarge,
        lineHeight: FONT_SIZES.xlarge * 1.9,
        textAlign: 'right',
        writingDirection: 'rtl',
        color: theme.text,
    },
    transliterationText: {
        fontSize: FONT_SIZES.medium,
        fontStyle: 'italic',
        lineHeight: 24,
        color: theme.text,
    },
    meaningText: {
        fontSize: FONT_SIZES.medium,
        lineHeight: 24,
        color: theme.text,
    },
    });
};
