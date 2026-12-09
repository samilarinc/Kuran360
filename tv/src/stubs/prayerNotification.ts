// The phone app's native prayer-notification module has no TV build. src/services/prayerTimes.ts imports it
// for the phone's reminders only; the TV reads the times, so Metro resolves the import to this empty stand-in.
export const PrayerNotification = null;
export type PrayerNotificationConfig = unknown;
export type PrayerWidgetData = unknown;
