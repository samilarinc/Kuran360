import React, { useState } from 'react';
import { View, Text, TextInput, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { FlatList } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { guideTarget } from '@/services/guide';
import { usePosts, useCreatePost, useThread } from '@/contexts/ForumContext';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';

export const ForumThreadScreen: React.FC<{ navigation: any; route: any }> = ({ navigation, route }) => {
  const threadId: string | undefined = route.params?.threadId;
  const { data: thread, isFetched: threadFetched } = useThread(threadId);
  const { data: posts = [] } = usePosts(threadId);
  const createPost = useCreatePost();
  const { user } = useAuth();
  const { t } = useTranslation();
  const { theme, common: styles } = useTheme();
  const [body, setBody] = useState('');

  const canSend = !!body.trim() && !createPost.isPending;

  const onReply = async () => {
    if (!user || !threadId || !canSend) return;
    try {
      const id = await createPost.mutateAsync({ threadId, body, mentions: [] });
      if (!id) throw new Error('rate limited');
      setBody('');
    } catch (e) {
      console.error('Error replying to forum thread:', e);
      Alert.alert(t('forumScreen.sendFailed'));
    }
  };

  // The question itself, above its replies
  const header = thread ? (
    <View style={styles.sectionCardCompact}>
      <Text style={[styles.title, styles.mbXs]}>{thread.title}</Text>
      {!!thread.authorName && <Text style={[styles.smallText, styles.mbSm]}>{thread.authorName}</Text>}
      <Text style={styles.text} selectable>{thread.body}</Text>
    </View>
  ) : threadFetched ? (
    <Text style={styles.note}>{t('forumThreadScreen.threadMissing')}</Text>
  ) : null;

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.container}>
      <AppHeader
        title={t('screenTitles.forumThread')}
        showBackButton={true}
        onBackPress={() => navigation.goBack()}
        showHomeButton={true}
        onHomePress={() => navigation.navigate('Main')}
      />
      {/* The reply box sits at the bottom: keep it above the keyboard */}
      <KeyboardAvoidingView style={styles.flex1} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          keepPlace="visit"
          data={posts}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={header}
          renderItem={({ item }) => (
            <View style={styles.sectionCardCompact}>
              {!!item.authorName && <Text style={[styles.smallText, styles.mbXs]}>{item.authorName}</Text>}
              <Text style={styles.text} selectable>{item.body}</Text>
            </View>
          )}
          ListEmptyComponent={thread ? <Text style={styles.note}>{t('forumThreadScreen.noReplies')}</Text> : null}
        />

        {user ? (
          thread && (
            <View ref={guideTarget('forum-thread-reply')} collapsable={false} style={styles.sectionCardCompact}>
              <TextInput
                style={[styles.compactInput, styles.textArea]}
                value={body}
                onChangeText={setBody}
                maxLength={10000}
                placeholder={t('forumThreadScreen.replyPlaceholder')}
                placeholderTextColor={theme.textSecondary}
                multiline
              />
              <AppButton
                title={t('forumThreadScreen.send')}
                onPress={onReply}
                variant="primary"
                disabled={!canSend}
                loading={createPost.isPending}
              />
            </View>
          )
        ) : (
          <Text style={styles.note}>{t('forumThreadScreen.signInToReply')}</Text>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};
