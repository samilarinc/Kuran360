import React, { useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, Alert } from 'react-native';
import { FlatList } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { guideTarget } from '@/services/guide';
import { useThreads, useCreateThread } from '@/contexts/ForumContext';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { VerseMention } from '@/types';
import { screenLinkProps } from '@/navigation/webLinks';

/** A "surah:verse" reference, or null when the text isn't one */
const parseMention = (text: string): VerseMention | null => {
  const match = text.trim().match(/^(\d+):(\d+)$/);
  return match ? { surahNumber: Number.parseInt(match[1], 10), verseNumber: Number.parseInt(match[2], 10) } : null;
};

export const ForumScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { data: threads = [] } = useThreads();
  const createThread = useCreateThread();
  const { user } = useAuth();
  const { theme, common: styles } = useTheme();
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [mention, setMention] = useState('');

  const canPost = !!title.trim() && !!body.trim() && !createThread.isPending;

  const onCreate = async () => {
    if (!user || !canPost) return;
    const parsed = parseMention(mention);
    try {
      const id = await createThread.mutateAsync({ title, body, mentions: parsed ? [parsed] : [] });
      if (!id) throw new Error('rate limited');
      setTitle('');
      setBody('');
      setMention('');
    } catch (e) {
      console.error('Error creating forum thread:', e);
      Alert.alert(t('forumScreen.sendFailed'));
    }
  };

  // The form scrolls with the list, so a short screen can still reach both
  const composer = user ? (
    <View ref={guideTarget('forum-new')} collapsable={false} style={styles.sectionCardCompact}>
      <Text style={styles.inputLabel}>{t('forumScreen.titleLabel')}</Text>
      <TextInput
        style={styles.compactInput}
        value={title}
        onChangeText={setTitle}
        maxLength={200}
        placeholder={t('forumScreen.titlePlaceholder')}
        placeholderTextColor={theme.textSecondary}
      />
      <Text style={styles.inputLabel}>{t('forumScreen.bodyLabel')}</Text>
      <TextInput
        style={[styles.compactInput, styles.textArea]}
        value={body}
        onChangeText={setBody}
        maxLength={10000}
        placeholder={t('forumScreen.bodyPlaceholder')}
        placeholderTextColor={theme.textSecondary}
        multiline
      />
      <Text style={styles.inputLabel}>{t('forumScreen.mentionLabel')}</Text>
      <TextInput
        style={styles.compactInput}
        value={mention}
        onChangeText={setMention}
        placeholder={t('forumScreen.mentionPlaceholder')}
        placeholderTextColor={theme.textSecondary}
        keyboardType="numbers-and-punctuation"
      />
      <AppButton
        title={t('forumScreen.createThread')}
        onPress={onCreate}
        variant="primary"
        disabled={!canPost}
        loading={createThread.isPending}
      />
    </View>
  ) : (
    <Text style={styles.note}>{t('forumScreen.signInToPost')}</Text>
  );

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.container}>
      <AppHeader
        title={t('screenTitles.forum')}
        showHomeButton={true}
        onHomePress={() => navigation.navigate('Main')}
      />
      <FlatList
        keepPlace="visit"
        data={threads}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={composer}
        renderItem={({ item, index }) => (
          <TouchableOpacity
            ref={index === 0 ? guideTarget('forum-thread') : undefined}
            style={styles.sectionCardCompact}
            onPress={() => navigation.navigate('ForumThread', { threadId: item.id })}
            {...screenLinkProps}
            accessibilityRole="button"
          >
            <Text style={styles.textStrong}>{item.title}</Text>
            <Text style={styles.smallText}>{t('forumScreen.replies', { count: item.replyCount ?? 0 })}</Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={<Text style={styles.note}>{t('forumScreen.noThreads')}</Text>}
      />
    </SafeAreaView>
  );
};
