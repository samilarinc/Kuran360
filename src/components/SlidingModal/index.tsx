import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, ModalProps, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useReduceMotion } from '@/hooks/useReduceMotion';

type SlidingModalProps = Omit<ModalProps, 'animationType' | 'transparent'>;

/** Modal's own "slide" moves the dark backdrop along with the sheet; here the backdrop fades in place and only the sheet moves */
export const SlidingModal: React.FC<SlidingModalProps> = ({ visible = true, children, ...props }) => {
    const { height } = useWindowDimensions();
    const reduceMotion = useReduceMotion();
    const progress = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const animation = Animated.timing(progress, {
            toValue: visible ? 1 : 0,
            duration: visible ? 260 : 200,
            easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
            useNativeDriver: Platform.OS !== 'web',
        });
        animation.start();
        return () => animation.stop();
    }, [visible, progress]);

    const translateY = reduceMotion ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] });

    return (
        <Modal {...props} visible={visible} transparent animationType="fade">
            <View style={styles.backdrop}>
                <Animated.View style={[styles.content, { transform: [{ translateY }] }]}>{children}</Animated.View>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', overflow: 'hidden' },
    content: { flex: 1 },
});
