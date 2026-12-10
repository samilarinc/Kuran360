import { StyleSheet } from 'react-native';
import { Theme } from '@/theme';

export const createStyles = (_theme: Theme) => StyleSheet.create({
    container: {
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
    },
    outerBorder: {
        position: 'absolute',
        top: 5,
        left: 5,
        right: 5,
        bottom: 5,
        borderWidth: 1,
    },
    innerBorder: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        borderWidth: 0.5,
    },
    content: {
        flex: 1,
        width: '100%',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 20,
    },
    titleContainer: {
        alignItems: 'center',
        marginBottom: 35,
    },
    title: {
        fontWeight: 'bold',
        textAlign: 'center',
    },
    titleLine: {
        height: 1.5,
        marginTop: 15,
    },
    textBlock: {
        width: '100%',
        alignItems: 'center',
    },
    arabicText: {
        textAlign: 'center',
        fontWeight: '600',
        writingDirection: 'rtl',
    },
    arabicTextCustomFont: {
        fontWeight: 'normal',
    },
    translationText: {
        textAlign: 'center',
        fontStyle: 'italic',
    },
    footer: {
        position: 'absolute',
        bottom: 35,
        width: '100%',
        alignItems: 'center',
    },
    footerText: {
        fontWeight: '500',
    },
    // Story (9:16): everything placed from computeStoryLayout
    story: {
        overflow: 'hidden',
    },
    storyFrame: {
        margin: 20,
    },
    storyMark: {
        position: 'absolute',
        left: 0,
        right: 0,
        alignItems: 'center',
    },
    storyMarkLabel: {
        letterSpacing: 0.5,
    },
    storyContent: {
        position: 'absolute',
        left: 0,
        right: 0,
        justifyContent: 'center',
        alignItems: 'center',
    },
    storyTranslation: {
        textAlign: 'center',
        fontStyle: 'italic',
    },
    storyReference: {
        textAlign: 'center',
    },
    ornament: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    ornamentRule: {
        height: 1.5,
    },
    // Night, dawn and the lattice: a soft shadow keeps the light text clear of stars and gold light
    onDarkShadow: {
        textShadowColor: 'rgba(0,0,0,0.5)',
        textShadowRadius: 10,
        textShadowOffset: { width: 0, height: 1 },
    },
});
