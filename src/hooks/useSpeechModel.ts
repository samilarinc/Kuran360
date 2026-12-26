import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { checkDeviceSupport, DeviceSupport, isModelSupported, speechModel } from '@/services/verseFinder';
import {
    DEFAULT_MODEL_ID,
    downloadModel,
    getDownloadedModels,
    getSelectedModelId,
    getVerseModel,
    setSelectedModelId,
    VERSE_MODELS,
    VerseModelId,
} from '@/services/verseModels';
import { DOWNLOAD_KEYS, useDownload, useDownloadFinished } from '@/services/downloads';

export type ModelState =
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'ready' }
    | { status: 'error'; message: string };

/** The speech model a screen listens with: what the device supports, which model is picked, its download and loading. */
export const useSpeechModel = () => {
    const { t } = useTranslation();
    const [support, setSupport] = useState<DeviceSupport | null>(null);
    const [downloaded, setDownloaded] = useState<Set<VerseModelId>>(new Set());
    const [selectedId, setSelectedId] = useState<VerseModelId | null>(null);
    const [modelState, setModelState] = useState<ModelState>(() =>
        speechModel.ready ? { status: 'ready' } : { status: 'idle' },
    );
    // The default model, downloaded by the mic when nothing is on the device yet
    const defaultModelDownload = useDownload(DOWNLOAD_KEYS.model(DEFAULT_MODEL_ID));
    const modelProgress = defaultModelDownload.progressOrNull;

    // The model the mic uses: the selected one, if it's downloaded and runs on this device
    const activeModel = selectedId && downloaded.has(selectedId) && (!support || isModelSupported(getVerseModel(selectedId), support))
        ? getVerseModel(selectedId)
        : null;
    const activeModelRef = useRef(activeModel);
    activeModelRef.current = activeModel;

    const refreshDownloaded = useCallback(async () => {
        setDownloaded(await getDownloadedModels());
    }, []);

    useEffect(() => {
        void (async () => {
            const [deviceSupport, saved, available] = await Promise.all([
                checkDeviceSupport(),
                getSelectedModelId(),
                getDownloadedModels(),
            ]);
            setSupport(deviceSupport);
            setDownloaded(available);
            // The saved model if it's still usable, otherwise the default
            const usable = VERSE_MODELS.filter(m => available.has(m.id) && isModelSupported(m, deviceSupport));
            setSelectedId(saved && usable.some(m => m.id === saved) ? saved : DEFAULT_MODEL_ID);
        })();
    }, []);

    // A download finished, here or on another screen: pick up the new model
    useDownloadFinished(refreshDownloaded);

    // Reflect a model that's no longer loaded (switched or deleted in the manager)
    useEffect(() => {
        if (speechModel.modelId !== activeModel?.id) setModelState({ status: 'idle' });
    }, [activeModel?.id, downloaded]);

    const { start: startDefaultDownload } = defaultModelDownload;
    const downloadDefaultModel = useCallback(() => {
        void startDefaultDownload((onProgress, signal) =>
            downloadModel(getVerseModel(DEFAULT_MODEL_ID), fraction => onProgress({ progress: Math.round(fraction * 100) }), signal),
        );
    }, [startDefaultDownload]);

    const loadModel = useCallback(async () => {
        const model = activeModelRef.current;
        if (!model) throw new Error(t('verseFinder.noModel'));
        if (!(speechModel.ready && speechModel.modelId === model.id)) setModelState({ status: 'loading' });
        try {
            await speechModel.load(model);
            setModelState({ status: 'ready' });
        } catch (e: any) {
            setModelState({ status: 'error', message: String(e?.message ?? e) });
            throw e;
        }
    }, [t]);

    const selectModel = useCallback((id: VerseModelId) => {
        setSelectedId(id);
        void setSelectedModelId(id);
    }, []);

    return {
        support,
        downloaded,
        selectedId,
        activeModel,
        activeModelRef,
        modelState,
        /** 0–100 while the default model downloads, otherwise null */
        modelProgress,
        modelDownloadError: defaultModelDownload.error,
        refreshDownloaded,
        downloadDefaultModel,
        loadModel,
        selectModel,
    };
};
