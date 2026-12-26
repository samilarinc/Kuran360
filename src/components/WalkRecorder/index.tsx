import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import * as Location from 'expo-location';
import * as Sharing from 'expo-sharing';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/AppButton';
import { useTheme } from '@/contexts/ThemeContext';
import { requestNotificationPermission } from '@/services/prayerTimes';
import { WalkKind, WalkRecorderNative, WalkRecording } from '../../../modules/walk-recorder';

const clock = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(part => String(part).padStart(2, '0')).join(':');

/** Admin and dev app only: records the raw sensors of a real walk, with a mark at the end of every lap. */
export const WalkRecorder: React.FC = () => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const [recording, setRecording] = useState<WalkRecording | null>(() => WalkRecorderNative?.state() ?? null);
    const [now, setNow] = useState(() => Date.now());
    const [denied, setDenied] = useState(false);
    const active = !!recording?.active;

    useEffect(() => {
        const subscription = WalkRecorderNative?.addListener('onChanged', setRecording);
        return () => subscription?.remove();
    }, []);
    useEffect(() => {
        if (!active) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [active]);

    if (!WalkRecorderNative || !recording) return null;

    const start = async (kind: WalkKind) => {
        const { granted } = await Location.requestForegroundPermissionsAsync();
        setDenied(!granted);
        if (!granted) return;
        await requestNotificationPermission().catch(() => false);
        await WalkRecorderNative?.start(kind, t(`walkRecorder.recording.${kind}`), t('walkRecorder.mark'));
    };

    return (
        <View style={[common.card, common.mbMd]}>
            <Text style={common.titleLarge}>{t('walkRecorder.title')}</Text>
            {active ? (
                <>
                    <Text style={[common.text, common.textCenter, common.mbMd]}>
                        {t(`walkRecorder.recording.${recording.kind}`)} {clock(Math.max(0, Math.floor((now - recording.startedAt) / 1000)))}
                    </Text>
                    <AppButton title={`${t('walkRecorder.mark')} (${recording.marks})`} size="large" onPress={() => WalkRecorderNative?.mark()} />
                    <AppButton title={t('walkRecorder.stop')} variant="outline" style={common.mtMd} onPress={() => WalkRecorderNative?.stop()} />
                </>
            ) : (
                <>
                    <AppButton title={t('walkRecorder.start.tawaf')} onPress={() => start('tawaf')} />
                    <AppButton title={t('walkRecorder.start.say')} style={common.mtSm} onPress={() => start('say')} />
                    {denied && <Text style={[common.text, common.textCenter, common.mtSm]}>{t('tawafTracking.errors.denied')}</Text>}
                    {recording.files.slice(0, 5).map(path => (
                        <AppButton
                            key={path}
                            title={t('walkRecorder.share', { name: path.split('/').pop()?.replace('.csv.gz', '') })}
                            variant="ghost"
                            size="small"
                            style={common.mtSm}
                            onPress={() => Sharing.shareAsync(`file://${path}`, { mimeType: 'application/gzip' })}
                        />
                    ))}
                </>
            )}
        </View>
    );
};
