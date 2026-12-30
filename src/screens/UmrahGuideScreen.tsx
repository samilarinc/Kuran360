import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Linking, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, ChevronUp, Navigation } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { ChecklistLink } from '@/components/ChecklistSection';
import { UmrahDuaText } from '@/components/UmrahDuaText';
import { UMRAH_DUAS, type UmrahDua } from '@/data/umrahDuas';
import { UMRAH_PLACES, UMRAH_SCHOOLS, UMRAH_STEPS, UMRAH_TOPICS, UmrahGuidePoint, UmrahSchool, pointText } from '@/data/umrahGuide';
import { directionsUrl } from '@/services/places';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, LINE_HEIGHTS, RADIUS, SPACING, Theme, TOUCH } from '@/theme';
import { screenLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';

const SCHOOL_KEY = '@umrah_guide_school';
const STEP_KEY = '@umrah_guide_step';
const MARK = 32;
const RAIL = 2;
const HEADER = TOUCH.primary;
/** From here the path stands on the left and the open step is read beside it */
const TWO_COLUMNS_FROM = 900;

const DUAS_BY_ID = new Map<string, UmrahDua>(UMRAH_DUAS.flatMap(c => c.duas).map(d => [d.id, d]));
const stepIndex = (id: string | null) => UMRAH_STEPS.findIndex(s => s.id === id);

/** Opened on `params.topic` when it is given, else on the step last read */
export const UmrahGuideScreen: React.FC<{ navigation: any; params?: { topic?: string } }> = ({ navigation, params }) => {
    const asked = UMRAH_TOPICS.find(({ id }) => id === params?.topic)?.id;
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const wide = useWindowDimensions().width >= TWO_COLUMNS_FROM;
    const [school, setSchool] = useState<UmrahSchool>('hanafi');
    const [open, setOpen] = useState<string | null>(asked ?? UMRAH_STEPS[0].id);
    /** The step last opened: the path is gilded up to it */
    const [reached, setReached] = useState(0);
    const [openDuas, setOpenDuas] = useState<string[]>([]);

    const scroll = useRef<ScrollView>(null);
    const detailScroll = useRef<ScrollView>(null);
    const offset = useRef(0);
    const heads = useRef<Record<string, { y: number; height: number }>>({});
    const sections = useRef<Record<string, View | null>>({});
    /** The section to bring to the top once its text is laid out */
    const pending = useRef<string | null>(asked ?? null);

    useEffect(() => {
        AsyncStorage.multiGet([SCHOOL_KEY, STEP_KEY])
            .then(([[, savedSchool], [, savedStep]]) => {
                if (savedSchool === 'hanafi' || savedSchool === 'shafii') setSchool(savedSchool);
                const index = stepIndex(savedStep);
                if (index > 0) {
                    setReached(index);
                    if (asked) return;
                    pending.current = savedStep;
                    setOpen(savedStep);
                }
            })
            .catch(() => {});
    }, [asked]);

    const chooseSchool = (next: UmrahSchool) => {
        setSchool(next);
        AsyncStorage.setItem(SCHOOL_KEY, next).catch(() => {});
    };

    const show = (id: string) => {
        pending.current = id;
        setOpen(id);
        setOpenDuas([]);
        detailScroll.current?.scrollTo({ y: 0, animated: false });
        const index = stepIndex(id);
        if (index >= 0) {
            setReached(index);
            AsyncStorage.setItem(STEP_KEY, id).catch(() => {});
        }
    };

    // Closed from its pinned header, the section is far above: go back to where it starts
    const close = (id: string) => {
        setOpen(null);
        setOpenDuas([]);
        const y = heads.current[id]?.y;
        if (Platform.OS !== 'web' && y !== undefined && offset.current > y) scroll.current?.scrollTo({ y, animated: false });
        if (Platform.OS === 'web') requestAnimationFrame(() => (sections.current[id] as any)?.scrollIntoView({ block: 'nearest' }));
    };

    const onBodyLayout = (id: string, y: number) => {
        if (pending.current !== id) return;
        pending.current = null;
        if (Platform.OS === 'web') (sections.current[id] as any)?.scrollIntoView({ block: 'start' });
        else scroll.current?.scrollTo({ y: y - (heads.current[id]?.height ?? HEADER), animated: false });
    };

    const toggleDua = (id: string) =>
        setOpenDuas(ids => ids.includes(id) ? ids.filter(d => d !== id) : [...ids, id]);

    const chevron = (expanded: boolean) => {
        const Icon = expanded ? ChevronUp : ChevronDown;
        return <Icon size={20} color={theme.textSecondary} />;
    };

    const renderPoints = (key: string) => {
        const points = t(key, { returnObjects: true }) as unknown as UmrahGuidePoint[];
        return (
            <View style={common.gapMd}>
                {points.map((point, i) => (
                    <View key={i} style={styles.point}>
                        <View style={[common.diamondMark, styles.bullet]} />
                        <View style={common.flex1}>
                            {point.title ? <Text style={[common.textStrong, styles.line]}>{point.title}</Text> : null}
                            <Text style={[common.text, styles.line]}>{pointText(point, school)}</Text>
                            {!!point.place && (
                                <View style={styles.placeLink}>
                                    <ChecklistLink
                                        label={t('mosqueReviews.directions')}
                                        icon={<Navigation size={16} color={theme.iconPrimary} />}
                                        onPress={() => Linking.openURL(directionsUrl(UMRAH_PLACES[point.place!]))} url={directionsUrl(UMRAH_PLACES[point.place])}
                                    />
                                </View>
                            )}
                        </View>
                    </View>
                ))}
            </View>
        );
    };

    const renderDua = (id: string, i: number) => {
        const dua = DUAS_BY_ID.get(id);
        if (!dua) return null;
        const expanded = openDuas.includes(id);
        return (
            <View key={id} style={i > 0 && common.listRowDivider}>
                <TouchableOpacity
                    style={common.listRow}
                    onPress={() => toggleDua(id)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                >
                    <Text style={[common.textStrong, common.flex1, styles.duaTitle]}>{t(`umrahDuasScreen.duas.${id}.title`)}</Text>
                    {chevron(expanded)}
                </TouchableOpacity>
                {expanded && <View style={styles.duaBody}><UmrahDuaText dua={dua} /></View>}
            </View>
        );
    };

    const renderStep = (step: typeof UMRAH_STEPS[number]) => (
        <View style={common.gapLg}>
            {step.counter && (
                <TouchableOpacity
                    style={styles.counter}
                    onPress={() => navigation.navigate('UmrahProgress')} {...screenLinkProps}
                    accessibilityRole="link"
                >
                    <Navigation size={20} color={theme.featuredIcon} />
                    <Text style={styles.counterText}>{t('screenTitles.umrahProgress')}</Text>
                    <ChevronRight size={20} color={theme.featuredMuted} />
                </TouchableOpacity>
            )}
            {renderPoints(`umrahGuideScreen.steps.${step.id}.points`)}
            {step.duaIds.length > 0 && <View style={common.groupCard}>{step.duaIds.map((id, i) => renderDua(id, i))}</View>}
        </View>
    );

    const stepHead = (step: typeof UMRAH_STEPS[number], i: number) => {
        const active = open === step.id;
        const key = `umrahGuideScreen.steps.${step.id}`;
        return (
            <TouchableOpacity
                ref={i === 0 ? guideTarget('umrah-guide-step') : undefined}
                style={styles.stepHead}
                onPress={() => (active && !wide ? close(step.id) : show(step.id))}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={wide ? { selected: active } : { expanded: active }}
            >
                <View style={styles.rail}>
                    <View style={[styles.path, i > reached && styles.pathAhead, i === 0 && styles.pathNone]} />
                    <View style={[styles.mark, i > reached && styles.markAhead, active && styles.markOpen]}>
                        <Text style={[styles.markText, active && styles.markTextOpen]}>{i + 1}</Text>
                    </View>
                    <View style={[styles.path, i >= reached && styles.pathAhead, i === UMRAH_STEPS.length - 1 && styles.pathNone]} />
                </View>
                <View style={[styles.stepLabel, active && !wide && styles.stepLabelOpen]}>
                    <Text style={[styles.stepTitle, common.flex1, wide && !active && styles.resting]}>{t(`${key}.title`)}</Text>
                    {step.ruled && <Text style={styles.ruling}>{t(`${key}.ruling.${school}`)}</Text>}
                    {!wide && chevron(active)}
                </View>
            </TouchableOpacity>
        );
    };

    const topicHead = ({ id, Icon }: typeof UMRAH_TOPICS[number], i: number) => {
        const active = open === id;
        const last = i === UMRAH_TOPICS.length - 1;
        return (
            <TouchableOpacity
                ref={i === 0 ? guideTarget('umrah-guide-topic') : undefined}
                style={[
                    common.listRow, common.listCardCell,
                    i === 0 && common.listCardCellFirst,
                    last && (wide || !active) && common.listCardCellLast,
                    wide && active && styles.topicSelected,
                ]}
                onPress={() => (active && !wide ? close(id) : show(id))}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={wide ? { selected: active } : { expanded: active }}
            >
                <Icon size={20} color={wide && active ? theme.featuredIcon : theme.accent} />
                <Text style={[common.textStrong, common.flex1, wide && active && styles.topicTitleSelected]}>
                    {t(`umrahGuideScreen.topics.${id}.title`)}
                </Text>
                {!wide && chevron(active)}
            </TouchableOpacity>
        );
    };

    const stepBody = (step: typeof UMRAH_STEPS[number], i: number) => (
        <View style={styles.stepBody}>
            <View style={styles.rail}>
                <View style={[styles.path, i >= reached && styles.pathAhead, i === UMRAH_STEPS.length - 1 && styles.pathNone]} />
            </View>
            <View style={[common.flex1, styles.stepContent]}>{renderStep(step)}</View>
        </View>
    );

    const topicBody = (id: string, i: number) => (
        <View style={[common.listCardCell, styles.topicBody, i === UMRAH_TOPICS.length - 1 && common.listCardCellLast]}>
            {renderPoints(`umrahGuideScreen.topics.${id}.points`)}
        </View>
    );

    const schools = (
        <View key="schools" ref={guideTarget('umrah-guide-school')} collapsable={false} style={[common.segmented, common.mbMd]} accessibilityRole="radiogroup">
            {UMRAH_SCHOOLS.map(s => {
                const active = school === s;
                return (
                    <TouchableOpacity
                        key={s}
                        style={[common.segment, styles.school, active && common.segmentActive]}
                        onPress={() => chooseSchool(s)}
                        activeOpacity={0.8}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: active }}
                    >
                        <Text style={[common.segmentText, styles.schoolText, active && common.segmentTextActive]}>
                            {t(`umrahGuideScreen.schools.${s}`)}
                        </Text>
                        {active && <View style={common.segmentGilding} />}
                    </TouchableOpacity>
                );
            })}
        </View>
    );
    const source = <Text key="source" style={[common.smallText, styles.source]}>{t('umrahGuideScreen.source')}</Text>;

    const guide = [
        ...UMRAH_STEPS.map((step, i) => ({ id: step.id, first: false, head: stepHead(step, i), body: () => stepBody(step, i) })),
        ...UMRAH_TOPICS.map((topic, i) => ({ id: topic.id, first: i === 0, head: topicHead(topic, i), body: () => topicBody(topic.id, i) })),
    ];

    const renderList = () => {
        const children: React.ReactElement[] = [schools];
        const sticky: number[] = [];
        for (const { id, first, head, body } of guide) {
            if (first) children.push(<View key="gap" style={styles.topicsGap} />);
            const headView = (
                <View
                    key={id}
                    style={[styles.head, Platform.OS === 'web' && styles.headWeb]}
                    onLayout={e => { heads.current[id] = e.nativeEvent.layout; }}
                >
                    {head}
                </View>
            );
            const bodyView = open === id && (
                <View key={`${id}-body`} onLayout={e => onBodyLayout(id, e.nativeEvent.layout.y)}>{body()}</View>
            );
            // On the web a pinned header has to leave with its own section, or a tall one shows behind the next.
            // Native headers push each other away, which needs them to be the list's direct children.
            if (Platform.OS === 'web') {
                children.push(<View key={id} ref={view => { sections.current[id] = view; }}>{headView}{bodyView}</View>);
            } else {
                sticky.push(children.length);
                children.push(headView);
                if (bodyView) children.push(bodyView);
            }
        }
        children.push(source);
        return (
            <ScrollView
                ref={scroll}
                style={common.flex1}
                contentContainerStyle={styles.list}
                stickyHeaderIndices={sticky.length ? sticky : undefined}
                onScroll={e => { offset.current = e.nativeEvent.contentOffset.y; }}
                scrollEventThrottle={16}
            >
                {children}
            </ScrollView>
        );
    };

    const renderColumns = () => {
        const step = UMRAH_STEPS.find(s => s.id === open);
        const topic = UMRAH_TOPICS.find(s => s.id === open);
        const shown = step ?? (topic ? null : UMRAH_STEPS[reached]);
        const key = shown ? `umrahGuideScreen.steps.${shown.id}` : `umrahGuideScreen.topics.${topic?.id}`;
        return (
            <View style={styles.columns}>
                <ScrollView style={styles.side} contentContainerStyle={styles.list}>
                    {schools}
                    {guide.map(({ id, first, head }) => <View key={id} style={first && styles.topicsFirst}>{head}</View>)}
                    {source}
                </ScrollView>
                <ScrollView ref={detailScroll} style={common.flex1} contentContainerStyle={styles.detail}>
                    <View style={styles.detailHead}>
                        <Text style={[common.titleLarge, common.mb0]} accessibilityRole="header">{t(`${key}.title`)}</Text>
                        {shown?.ruled && <Text style={styles.ruling}>{t(`${key}.ruling.${school}`)}</Text>}
                    </View>
                    {shown ? renderStep(shown) : renderPoints(`${key}.points`)}
                </ScrollView>
            </View>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.umrahGuide')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            {wide ? renderColumns() : renderList()}
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    list: {
        padding: SPACING.md,
        paddingBottom: SPACING.xl,
    },
    school: {
        minHeight: TOUCH.min,
    },
    schoolText: {
        fontSize: FONT_SIZES.medium,
    },
    // Opaque: the open section's text passes under its pinned header
    head: {
        backgroundColor: theme.background,
    },
    headWeb: {
        position: 'sticky' as 'relative',
        top: 0,
        zIndex: 1,
    },
    stepHead: {
        flexDirection: 'row',
        gap: SPACING.md,
        minHeight: HEADER,
    },
    stepBody: {
        flexDirection: 'row',
        gap: SPACING.md,
    },
    stepContent: {
        paddingTop: SPACING.md,
        paddingBottom: SPACING.lg,
    },
    stepLabel: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        paddingVertical: SPACING.xs,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: 'transparent',
    },
    stepLabelOpen: {
        borderBottomColor: theme.border,
    },
    stepTitle: {
        fontSize: 18,
        lineHeight: 26,
        fontWeight: 'bold',
        color: theme.text,
    },
    resting: {
        fontWeight: '600',
        color: theme.textSecondary,
    },
    ruling: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.accent,
    },
    rail: {
        width: MARK,
        alignItems: 'center',
    },
    path: {
        flex: 1,
        width: RAIL,
        backgroundColor: theme.accent,
    },
    pathAhead: {
        opacity: 0.35,
    },
    pathNone: {
        opacity: 0,
    },
    mark: {
        width: MARK,
        height: MARK,
        borderRadius: MARK / 2,
        borderWidth: RAIL,
        borderColor: theme.accent,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.cardBackground,
    },
    markAhead: {
        borderColor: theme.accent + '59',
    },
    markOpen: {
        backgroundColor: theme.featured,
        borderColor: theme.accent,
    },
    markText: {
        fontSize: FONT_SIZES.small,
        fontWeight: '700',
        color: theme.accent,
    },
    markTextOpen: {
        color: theme.featuredIcon,
    },
    point: {
        flexDirection: 'row',
        gap: SPACING.sm,
    },
    bullet: {
        width: 6,
        height: 6,
        marginTop: 9,
        borderColor: theme.accent,
    },
    line: {
        lineHeight: LINE_HEIGHTS.medium,
    },
    // The link's own padding is taken back so that its icon lines up with the text above
    placeLink: {
        flexDirection: 'row',
        marginLeft: -SPACING.sm,
    },
    counter: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: TOUCH.primary,
        paddingHorizontal: SPACING.md,
        borderRadius: RADIUS.md,
        borderWidth: 1,
        borderColor: theme.featuredBorder,
        backgroundColor: theme.featured,
    },
    counterText: {
        flex: 1,
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.featuredText,
    },
    duaTitle: {
        color: theme.iconPrimary,
    },
    duaBody: {
        paddingHorizontal: SPACING.md,
    },
    topicsGap: {
        height: SPACING.lg,
    },
    topicsFirst: {
        marginTop: SPACING.lg,
    },
    topicBody: {
        padding: SPACING.md,
        paddingBottom: SPACING.lg,
    },
    topicSelected: {
        backgroundColor: theme.featured,
    },
    topicTitleSelected: {
        color: theme.featuredText,
    },
    source: {
        marginTop: SPACING.lg,
        lineHeight: LINE_HEIGHTS.small,
    },
    columns: {
        flex: 1,
        flexDirection: 'row',
        width: '100%',
        maxWidth: 1160,
        alignSelf: 'center',
    },
    side: {
        flexGrow: 0,
        width: 400,
    },
    detail: {
        maxWidth: 720,
        padding: SPACING.xl,
        paddingTop: SPACING.lg,
    },
    detailHead: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: SPACING.md,
        marginBottom: SPACING.lg,
    },
});
