import React, { Fragment, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { ErrorView } from '@/components/ErrorView';
import { LoadingView } from '@/components/LoadingView';
import { RuledHeading } from '@/components/RuledHeading';
import { ScrollView } from '@/components/Scrollable';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useScreenScroll } from '@/hooks/useScreenState';
import { screenLinkProps } from '@/navigation/webLinks';
import { getSermonIndex, groupByMonth, SermonEntry } from '@/services/hutbe';
import { SPACING, Theme } from '@/theme';
import { fromIsoDate } from '@/utils/umrahTrip';
import { guideTarget } from '@/services/guide';

/** The sermons before the newest one, by month */
export const HutbeArchiveScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const [sermons, setSermons] = useState<SermonEntry[] | null>(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const scroll = useScreenScroll();
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    useEffect(() => {
        let cancelled = false;
        setFailed(false);
        getSermonIndex()
            .then(entries => { if (!cancelled) setSermons(entries.slice(1)); })
            .catch(() => { if (!cancelled) setFailed(true); });
        return () => { cancelled = true; };
    }, [attempt]);

    const renderSermon = (entry: SermonEntry, i: number, entries: SermonEntry[]) => (
        <TouchableOpacity
            key={entry.id}
            ref={entry.id === sermons?.[0]?.id ? guideTarget('hutbe-archive-sermon') : undefined}
            style={[common.listRow, common.listCardCell, i === 0 && common.listCardCellFirst, i === entries.length - 1 && common.listCardCellLast]}
            onPress={() => navigation.navigate('Hutbe', { sermonId: entry.id })}
            activeOpacity={0.6}
            accessibilityRole="link"
            accessibilityLabel={`${fromIsoDate(entry.date)?.toLocaleDateString(locale, { day: 'numeric', month: 'long' })}, ${entry.title}`}
            {...screenLinkProps}
        >
            <Text style={[common.textStrong, styles.day]}>{Number(entry.date.slice(8))}</Text>
            <Text style={[common.mealText, common.flex1]}>{entry.title}</Text>
            <ChevronRight size={16} color={theme.accent} />
        </TouchableOpacity>
    );

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('hutbeScreen.archive')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            {failed ? (
                <ErrorView text={t('hutbeScreen.loadError')} retryText={t('hutbeScreen.retry')} onRetry={() => setAttempt(n => n + 1)} />
            ) : !sermons ? (
                <LoadingView />
            ) : (
                <ScrollView
                    ref={scroll.ref}
                    onScroll={scroll.onScroll}
                    onContentSizeChange={scroll.onContentSizeChange}
                    scrollEventThrottle={scroll.scrollEventThrottle}
                    style={common.flex1}
                    contentContainerStyle={styles.content}
                >
                    {groupByMonth(sermons).map(({ month, entries }) => (
                        <Fragment key={month}>
                            <RuledHeading title={fromIsoDate(`${month}-01`)!.toLocaleDateString(locale, { month: 'long', year: 'numeric' })} />
                            {entries.map(renderSermon)}
                        </Fragment>
                    ))}
                </ScrollView>
            )}
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: SPACING.md, paddingBottom: SPACING.xl },
    // The day of the month in a column of its own, so the titles line up
    day: { minWidth: 32, color: theme.accent, fontVariant: ['tabular-nums'] },
});
