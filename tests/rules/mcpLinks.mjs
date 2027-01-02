/**
 * The mcpLinks rules, tried in the Firestore emulator (needs Java):
 *   firebase emulators:exec --only firestore --project demo-kuran360 "node tests/rules/mcpLinks.mjs"
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const HOST = process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT;
// Only ever an emulator: a live project has no such host
assert.ok(HOST && PROJECT?.startsWith('demo-'), 'run it with firebase emulators:exec');
const DATABASE = `projects/${PROJECT}/databases/(default)`;
const DOCUMENTS = `http://${HOST}/v1/${DATABASE}/documents`;
const OWNER = readFileSync(new URL('../../src/constants/admin.ts', import.meta.url), 'utf8').match(/ADMIN_UID = '(\w+)'/)[1];

const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
/** The emulator takes unsigned tokens; 'owner' is its own name for no rules at all */
const headers = who => ({
    'Content-Type': 'application/json',
    ...(who && { Authorization: `Bearer ${who === 'owner' ? who : `${part({ alg: 'none' })}.${part({ sub: who, user_id: who, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: 1, exp: 9999999999 })}.`}` }),
});
const call = async (who, url, method = 'GET', body) => {
    const response = await fetch(url, { method, headers: headers(who), body: body && JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
};
const name = path => `${DATABASE}/documents/${path}`;
const commit = async (who, ...writes) => (await call(who, `${DOCUMENTS}:commit`, 'POST', { writes })).status;
const write = (path, fields, now = ['createdAt'], more = {}) => ({
    update: { name: name(path), fields },
    ...(now.length && { updateTransforms: now.map(fieldPath => ({ fieldPath, setToServerValue: 'REQUEST_TIME' })) }),
    ...more,
});
const remove = path => ({ delete: name(path) });
const text = stringValue => ({ stringValue });
const newId = () => createHash('sha256').update(randomBytes(24)).digest('hex');
const giveRole = (uid, role) => commit('owner', role ? write(`roles/${uid}`, { role: text(role) }, []) : remove(`roles/${uid}`));
const look = (id, who) => call(who, `${DOCUMENTS}/mcpLinks/${id}?mask.fieldPaths=uid`);
const create = (who, uid = who, id = newId()) => commit(who, write(`mcpLinks/${id}`, { uid: text(uid) })).then(status => ({ status, id }));
const list = (who, uid) => call(who, `${DOCUMENTS}:runQuery`, 'POST', {
    structuredQuery: {
        from: [{ collectionId: 'mcpLinks' }],
        ...(uid && { where: { fieldFilter: { field: { fieldPath: 'uid' }, op: 'EQUAL', value: text(uid) } } }),
    },
});

await giveRole('tester', 'tester');
await giveRole('admin', 'admin');

test('testers, admins and the owner make links that anyone who knows them can read', async () => {
    for (const who of ['tester', 'admin', OWNER]) {
        const { status, id } = await create(who);
        assert.equal(status, 200, who);
        const { status: read, body } = await look(id);
        assert.equal(read, 200, who);
        assert.equal(body.fields.uid.stringValue, who);
    }
});

test('nobody else makes one', async () => {
    assert.equal((await create('plain')).status, 403);
    assert.equal((await create(undefined, 'tester')).status, 403);
});

test('a link is always one\'s own', async () => {
    assert.equal((await create('tester', 'admin')).status, 403);
    assert.equal((await create('tester', OWNER)).status, 403);
    assert.equal((await create(OWNER, 'tester')).status, 403);
});

test('ids, keys and types are exact', async () => {
    const good = newId();
    for (const id of ['x', good.slice(1), `${good}0`, good.toUpperCase().replace(/^./, 'A'), `g${good.slice(1)}`]) {
        assert.equal((await create('tester', 'tester', id)).status, 403, id);
    }
    const path = `mcpLinks/${good}`;
    const uid = text('tester');
    assert.equal(await commit('tester', write(path, { uid, more: text('x') })), 403);
    assert.equal(await commit('tester', write(path, { uid }, [])), 403);
    assert.equal(await commit('tester', write(path, {})), 403);
    assert.equal(await commit('tester', write(path, { uid, createdAt: { integerValue: '1' } }, [])), 403);
    assert.equal(await commit('tester', write(path, { uid, createdAt: { timestampValue: '2020-01-01T00:00:00Z' } }, [])), 403);
    assert.equal(await commit('tester', write(path, { uid: { integerValue: '1' } })), 403);
});

test('no change afterwards, by anyone', async () => {
    const { id } = await create('tester');
    for (const who of ['tester', 'admin', OWNER]) {
        assert.equal(await commit(who, write(`mcpLinks/${id}`, { uid: text(who) })), 403, who);
    }
});

test('losing the role closes the link, getting it back opens it', async () => {
    await giveRole('leaving', 'tester');
    const { id } = await create('leaving');
    assert.equal((await look(id)).status, 200);
    for (const role of [null, 'user']) {
        await giveRole('leaving', role);
        const closed = await look(id);
        const unknown = await look(newId());
        assert.equal(closed.status, 403, String(role));
        assert.deepEqual([unknown.status, unknown.body.error.status], [closed.status, closed.body.error.status]);
        assert.equal((await create('leaving')).status, 403);
    }
    // Still theirs to see and remove, when they delete their account too
    assert.equal((await list('leaving', 'leaving')).body[0].document.name, name(`mcpLinks/${id}`));
    await giveRole('leaving', 'admin');
    assert.equal((await look(id)).status, 200);
    await giveRole('leaving', null);
    assert.equal(await commit('leaving', remove(`mcpLinks/${id}`)), 200);
});

test('only one\'s own links are listed', async () => {
    await create('tester');
    const { status, body } = await list('tester', 'tester');
    assert.equal(status, 200);
    assert.ok(body.length && body.every(({ document }) => document.fields.uid.stringValue === 'tester'));
    for (const [who, uid] of [['tester', undefined], ['tester', 'admin'], ['admin', 'tester'], [undefined, 'tester'], [undefined, undefined], ['plain', 'tester']]) {
        assert.equal((await list(who, uid)).status, 403, `${who} ${uid}`);
    }
});

test('a link is deleted by who made it and by the owner', async () => {
    const { id } = await create('tester');
    for (const who of [undefined, 'plain', 'admin']) assert.equal(await commit(who, remove(`mcpLinks/${id}`)), 403, String(who));
    assert.equal(await commit('tester', remove(`mcpLinks/${id}`)), 200);
    assert.equal((await look(id)).status, 403);
    const another = await create('tester');
    assert.equal(await commit(OWNER, remove(`mcpLinks/${another.id}`)), 200);
});

test('the server can tell that the rules are there, and nobody can make that document', async () => {
    assert.equal((await look('rules')).status, 404);
    assert.equal((await create('tester', 'tester', 'rules')).status, 403);
    assert.equal((await create(OWNER, OWNER, 'rules')).status, 403);
});

test('renewing takes the old link and makes the new one in one step', async () => {
    const { id: old } = await create('tester');
    const fresh = newId();
    assert.equal(await commit('tester', remove(`mcpLinks/${old}`), write(`mcpLinks/${fresh}`, { uid: text('tester') })), 200);
    assert.equal((await look(old)).status, 403);
    assert.equal((await look(fresh)).status, 200);
});
