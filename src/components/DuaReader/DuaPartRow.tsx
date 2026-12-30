import React, { useEffect, useRef } from 'react';
import { Animated, Linking, StyleProp, StyleSheet, Text, TextStyle, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ExternalLink } from 'lucide-react-native';
import { RubElHizb } from '@/components/RubElHizb';
import { SpokenWordMarker, useHiddenWordStyle } from '@/components/SpokenWordMarker';
import { createStyles as createVerseStyles } from '@/components/Verse/index.styles';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { DuaPart } from '@/data/duas';
import type { ActiveWord } from '@/hooks/useActiveWordIndex';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { externalLinkProps } from '@/navigation/webLinks';
import { WORD_END, wordEndStyle } from '@/utils/wordEndRoom';
import { guideTarget } from '@/services/guide';
import { createStyles, STAR_SIZE } from './index.styles';

const DIMMED = 0.42;
const DIM_MS = 350;

/** The stretch of the thread beside a row, gilded as far as the recording has come (0-1) */
const Thread: React.FC<{ wide: boolean; filled: number }> = ({ wide, filled }) => {
    const styles = useThemedStyles(createStyles);
    return (
        <View style={[styles.thread, wide && styles.threadWide]} pointerEvents="none">
            <View style={[styles.threadFilled, { height: `${filled * 100}%` }]} />
        </View>
    );
};

export const DuaSectionHeading: React.FC<{ title: string; wide: boolean; reached: boolean }> = ({ title, wide, reached }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    return (
        <View style={[styles.section, wide && styles.sectionWide]}>
            <Thread wide={wide} filled={reached ? 1 : 0} />
            <View style={[styles.star, wide && styles.starWide]} pointerEvents="none">
                <RubElHizb size={STAR_SIZE} color={theme.accent} fill={reached ? theme.accent : theme.background} />
            </View>
            {wide && <View style={styles.rule} />}
            <View style={[styles.sectionName, wide && styles.half]}>
                <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
                <View style={styles.rule} />
            </View>
        </View>
    );
};

interface DuaPartRowProps {
    part: DuaPart;
    index: number;
    meaning?: string;
    /** Arabic and meaning on facing pages, with the thread as the spine between them */
    wide: boolean;
    arabicStyle: StyleProp<TextStyle>;
    showTransliteration: boolean;
    tracking: boolean;
    activeWord: Omit<ActiveWord, 'isPlaying'> | null;
    isPlaying: boolean;
    rate: number;
    /** How much of the part has been recited, 0-1 */
    filled: number;
    reached: boolean;
    /** Another part is being recited */
    dimmed: boolean;
    /** Plays from this part; left out when there is no recording of it */
    onPlay?: (index: number) => void;
    onLayout: (index: number, layout: { y: number; height: number }) => void;
}

export const DuaPartRow = React.memo<DuaPartRowProps>(({
    part, index, meaning, wide, arabicStyle, showTransliteration, tracking, activeWord, isPlaying, rate, filled, reached, dimmed, onPlay, onLayout,
}) => {
    const { theme } = useTheme();
    const { t } = useTranslation();
    const verseStyles = useThemedStyles(createVerseStyles);
    const styles = useThemedStyles(createStyles);
    const reduceMotion = useReduceMotion();
    const opacity = useRef(new Animated.Value(dimmed ? DIMMED : 1)).current;
    const { article } = part;

    useEffect(() => {
        const fade = Animated.timing(opacity, { toValue: dimmed ? DIMMED : 1, duration: reduceMotion ? 0 : DIM_MS, useNativeDriver: true });
        fade.start();
        return () => fade.stop();
    }, [dimmed, opacity, reduceMotion]);

    return (
        <TouchableOpacity
            ref={index === 0 ? guideTarget('duas-part') : undefined}
            activeOpacity={0.8}
            disabled={!onPlay}
            onPress={() => onPlay?.(index)}
            onLayout={event => onLayout(index, event.nativeEvent.layout)}
            style={[styles.part, wide && styles.partWide]}
        >
            <Thread wide={wide} filled={filled} />
            <View style={[styles.knot, wide && styles.knotWide, reached && styles.knotReached]} pointerEvents="none" />
            <Animated.View style={[wide ? styles.facingPages : styles.stacked, { opacity }]}>
                <View style={wide && styles.half}>
                    {tracking && part.words ? (
                        <TrackedArabic text={part.arabic} textStyle={arabicStyle} active={activeWord} isPlaying={isPlaying} rate={rate} />
                    ) : (
                        <Text style={arabicStyle}>{part.arabic}</Text>
                    )}
                </View>
                <View style={[styles.latin, wide && styles.half]}>
                    {showTransliteration && part.transliteration && (
                        <Text style={verseStyles.transliterationText}>{part.transliteration}</Text>
                    )}
                    {!!meaning && <Text style={verseStyles.translationText}>{meaning}</Text>}
                    {article && (
                        <TouchableOpacity
                            style={styles.article}
                            onPress={() => { Linking.openURL(article.url).catch(() => { }); }}
                            accessibilityRole="link"
                            {...externalLinkProps(article.url)}
                        >
                            <Text style={styles.articleText}>{t('duas.articleLink', { title: article.title })}</Text>
                            <ExternalLink size={14} color={theme.accent} />
                        </TouchableOpacity>
                    )}
                </View>
            </Animated.View>
        </TouchableOpacity>
    );
});
DuaPartRow.displayName = 'DuaPartRow';

/** Arabic laid out word by word (as in the verse cards), with the recited words in gilded ink and the current one filling with it. */
const TrackedArabic: React.FC<{
    text: string;
    textStyle: StyleProp<TextStyle>;
    active: Omit<ActiveWord, 'isPlaying'> | null;
    isPlaying: boolean;
    rate: number;
}> = ({ text, textStyle, active, isPlaying, rate }) => {
    const wordStyle = [textStyle, wordEndStyle(StyleSheet.flatten(textStyle)?.fontSize ?? 14)];
    const { theme } = useTheme();
    const verseStyles = useThemedStyles(createVerseStyles);
    const styles = useThemedStyles(createStyles);
    const hiddenWordStyle = useHiddenWordStyle();
    const words = text.split(' ');

    return (
        <View style={verseStyles.inlineArabicRow}>
            {words.map((word, index) => (
                <View key={index} style={verseStyles.inlineArabicWordWrap}>
                    <View style={verseStyles.spokenWordBox}>
                        <Text style={[wordStyle, active && index < active.index && styles.recitedWord, active?.index === index && hiddenWordStyle]}>
                            {word}{WORD_END}
                        </Text>
                        {active?.index === index && (
                            <SpokenWordMarker
                                word={word}
                                textStyle={wordStyle}
                                elapsedMs={active.elapsedMs}
                                durationMs={active.durationMs}
                                isPlaying={isPlaying}
                                playbackRate={rate}
                                padX={0}
                                ink={theme.accent}
                            />
                        )}
                    </View>
                    {index < words.length - 1 && (
                        <Text style={textStyle}> </Text>
                    )}
                </View>
            ))}
        </View>
    );
};
