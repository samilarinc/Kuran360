import { addPendingSettings, newerThanCloud, withoutSent } from '@/utils/settingsPending';

describe('unsent settings', () => {
    const pending = addPendingSettings(addPendingSettings(null, 'a', { theme: 'dark' }, 10), 'a', { surahFontSize: 30 }, 20);

    it('win over the account unless it changed the same field later', () => {
        expect(newerThanCloud(pending, 'a', {})?.values).toEqual({ theme: 'dark', surahFontSize: 30 });
        expect(newerThanCloud(pending, 'a', { changedAt: { theme: 15, surahFontSize: 15 } })?.values).toEqual({ surahFontSize: 30 });
        expect(newerThanCloud(pending, 'a', { changedAt: { theme: 25, surahFontSize: 25 } })).toBeNull();
    });

    it('never go to another account', () => {
        expect(newerThanCloud(pending, 'b', {})).toBeNull();
        expect(addPendingSettings(pending, 'b', { theme: 'light' }, 30).values).toEqual({ theme: 'light' });
    });

    it('stay when changed again while being sent', () => {
        const later = addPendingSettings(pending, 'a', { theme: 'light' }, 30);
        expect(withoutSent(later, pending)?.values).toEqual({ theme: 'light' });
        expect(withoutSent(pending, pending)).toBeNull();
    });
});
