jest.mock('react-native', () => ({ Platform: { OS: 'android', Version: 34 } }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('expo-constants', () => ({ expoConfig: { version: '1.2.0' } }));

import { newIssueUrl, toRoadmapIssues } from '@/services/githubIssues';

describe('toRoadmapIssues', () => {
    it('drops pull requests and reads kind and area from labels', () => {
        const issues = toRoadmapIssues([
            { number: 1, title: 'A', html_url: 'u1', labels: [{ name: 'bug' }, { name: 'area:prayer' }], updated_at: '2026-12-08T08:00:00Z', comments: 2 },
            { number: 2, title: 'B', labels: [{ name: 'enhancement' }, { name: 'area:nowhere' }] },
            { number: 3, title: 'PR', pull_request: {} },
        ]);
        expect(issues).toHaveLength(2);
        expect(issues[0]).toMatchObject({ number: 1, kind: 'bug', area: 'prayer', updated: '2026-12-08', comments: 2, url: 'u1' });
        expect(issues[1]).toMatchObject({ number: 2, kind: 'idea', area: null });
    });
});

describe('newIssueUrl', () => {
    it('labels the issue and carries the app version in the body', () => {
        const url = newIssueUrl('bug', 'Ne oldu?');
        expect(url).toContain('/issues/new?labels=bug&body=');
        expect(decodeURIComponent(url.split('body=')[1])).toContain('Kuran360 1.2.0');
    });
});
