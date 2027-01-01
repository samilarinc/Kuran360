import { StyleSheet } from 'react-native';
import type { CommonStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, SPACING, Theme, TOUCH } from '@/theme';

export const STAR_SIZE = 22;
const KNOT_SIZE = 10;
const PLAY_SIZE = 50;
// Middle of the thread from the column's left edge, under the middle of the play button
const THREAD_X = PLAY_SIZE / 2;
const THREAD_WIDTH = 2;
/** From the spine to the text on either side */
const SPINE_ROOM = 34;
const COLUMN_WIDTH = 1080;

export const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    content: {
        width: '100%',
        maxWidth: COLUMN_WIDTH,
        alignSelf: 'center',
        paddingHorizontal: SPACING.md,
        paddingBottom: SPACING.xl * 2,
    },
    intro: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        paddingVertical: SPACING.lg,
    },
    introWide: { justifyContent: 'center' },
    play: {
        width: PLAY_SIZE,
        height: PLAY_SIZE,
        borderRadius: PLAY_SIZE / 2,
        padding: 3,
        backgroundColor: theme.featured,
    },
    playRing: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: PLAY_SIZE / 2,
        borderWidth: 2,
        borderColor: theme.featuredIcon,
    },
    reciter: { ...common.textStrong },
    failed: { ...common.smallText, color: theme.error },

    thread: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: THREAD_X - THREAD_WIDTH / 2,
        width: THREAD_WIDTH,
        backgroundColor: theme.accent + '47',
    },
    threadWide: { left: '50%', marginLeft: -THREAD_WIDTH / 2 },
    threadFilled: { width: THREAD_WIDTH, backgroundColor: theme.accent },

    section: {
        paddingTop: SPACING.md,
        paddingBottom: SPACING.xs,
        paddingLeft: THREAD_X + SPACING.lg,
        justifyContent: 'center',
    },
    sectionWide: { flexDirection: 'row', alignItems: 'center', paddingLeft: 0, gap: SPINE_ROOM * 2 },
    sectionName: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm + SPACING.xs, minHeight: STAR_SIZE },
    sectionTitle: { ...common.textStrong, color: theme.iconPrimary, flexShrink: 1 },
    rule: { flex: 1, height: 1, backgroundColor: theme.accent + '55' },
    star: {
        position: 'absolute',
        left: THREAD_X - STAR_SIZE / 2,
        top: SPACING.md,
        bottom: SPACING.xs,
        justifyContent: 'center',
    },
    starWide: { left: '50%', marginLeft: -STAR_SIZE / 2 },

    part: {
        paddingLeft: THREAD_X + SPACING.lg,
        paddingTop: SPACING.md,
        paddingBottom: SPACING.md,
    },
    partWide: { paddingLeft: 0 },
    knot: {
        position: 'absolute',
        left: THREAD_X - KNOT_SIZE / 2,
        top: SPACING.xl,
        width: KNOT_SIZE,
        height: KNOT_SIZE,
        transform: [{ rotate: '45deg' }],
        borderWidth: 1.5,
        borderColor: theme.accent,
        backgroundColor: theme.background,
    },
    knotWide: { left: '50%', marginLeft: -KNOT_SIZE / 2 },
    knotReached: { backgroundColor: theme.accent },
    stacked: { gap: SPACING.sm },
    // The Arabic comes first, on the right page
    facingPages: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: SPINE_ROOM * 2 },
    half: { flex: 1, flexBasis: 0 },
    latin: { gap: SPACING.sm },
    recitedWord: { color: theme.accent },
    article: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: SPACING.sm,
        minHeight: TOUCH.min,
    },
    articleText: { ...common.textStrong, fontSize: FONT_SIZES.medium, color: theme.iconPrimary, flexShrink: 1 },

    dock: { backgroundColor: theme.featured, paddingHorizontal: SPACING.md, paddingBottom: SPACING.sm },
    dockColumn: { width: '100%', maxWidth: COLUMN_WIDTH, alignSelf: 'center' },
    seekLine: { flexDirection: 'row', gap: 3 },
    // Taller than the line so it's easy to hit
    stretch: { height: 24, justifyContent: 'center' },
    stretchLine: { height: 4, backgroundColor: theme.featuredText + '2E' },
    stretchFilled: { height: 4, backgroundColor: theme.featuredIcon },
    dockRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
    dockButton: { minWidth: TOUCH.min, height: TOUCH.min, alignItems: 'center', justifyContent: 'center' },
    dockTexts: { flex: 1 },
    dockTitle: { ...common.textStrong, color: theme.featuredText },
    dockClock: { ...common.smallText, color: theme.featuredMuted, fontVariant: ['tabular-nums'] },
    dockRate: { ...common.textStrong, color: theme.featuredIcon },
});
