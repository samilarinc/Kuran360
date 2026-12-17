// The TV app has no expo-updates (no OTA). Shared code (src/services/viewAsMode.ts) requires it lazily to restart
// the app; rejecting here sends it to its DevSettings.reload() fallback.
export const reloadAsync = async (): Promise<void> => {
  throw new Error('expo-updates is not available on TV');
};
