let mockOS = 'android';
let mockUpdates: object = {};
jest.mock('react-native', () => ({ Platform: { get OS() { return mockOS; } } }));
jest.mock('expo', () => ({ requireOptionalNativeModule: () => ({ nativeApplicationVersion: '1.4.0', nativeBuildVersion: '62' }) }));
jest.mock('expo-updates', () => mockUpdates);

const t = ((key: string, values: object = {}) => [key, ...Object.values(values)].join(' ')) as any;
const text = () => {
    jest.resetModules();
    return (require('@/utils/appVersion') as typeof import('@/utils/appVersion')).getAppVersionText(t, 'tr');
};

it('names the installed build and the update running on it', () => {
    mockUpdates = { isEmbeddedLaunch: false, createdAt: new Date(2027, 0, 1, 1, 5), updateId: 'a1b2c3d4-0000' };
    const [build, ota] = text()!.split('\n');
    expect(build).toBe('appUpdate.build Android 1.4.0 62');
    expect(ota).toMatch(/^appUpdate\.ota 1 Ocak 2027.*01:05 a1b2c3d4$/);
});

it('says so when the build runs its own code', () => {
    mockUpdates = { isEmbeddedLaunch: true, createdAt: new Date(), updateId: 'a1b2c3d4-0000' };
    expect(text()).toBe('appUpdate.build Android 1.4.0 62\nappUpdate.noOta');
});

it('has nothing to say on the web', () => {
    mockOS = 'web';
    expect(text()).toBeNull();
});
