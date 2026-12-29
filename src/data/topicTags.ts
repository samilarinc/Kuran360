/** Topic tags of every verse, by surah: comma-separated, in verse order. Its own chunk on the web, as only the topic search needs it. */
export const loadTopicTags = async (): Promise<Record<string, string[]>> => (await import('./topicTags.json')).default;
