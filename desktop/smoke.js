// Starts the installed app and checks that the site loads and the subtitle window opens: node smoke.js <app> <screenshot>
const { Buffer } = require('node:buffer');
const { spawn } = require('node:child_process');
const { writeFileSync, mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const [executable, screenshot] = process.argv.slice(2);
const PORT = 9333;
const profile = mkdtempSync(join(tmpdir(), 'kuran360-smoke-'));
const app = spawn(executable, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`], { stdio: 'inherit' });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const until = async (what, check) => {
    for (const end = Date.now() + 30_000; Date.now() < end; await wait(300)) {
        const result = await check().catch(() => null);
        if (result) return result;
    }
    throw new Error(`Timed out waiting for ${what}`);
};

const main = async () => {
    const page = await until('the window', async () =>
        (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((target) => target.url.startsWith('https://kuran360.com')));
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    const answers = new Map();
    socket.onmessage = ({ data }) => { const { id, result } = JSON.parse(data); answers.get(id)?.(result); };
    let last = 0;
    const send = (method, params = {}) => new Promise((resolve) => {
        answers.set(++last, resolve);
        socket.send(JSON.stringify({ id: last, method, params }));
    });
    const evaluate = async (expression) =>
        (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })).result.value;

    await until('the page', () => evaluate("document.body.innerText.trim().length > 40"));
    writeFileSync(screenshot, Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
    const size = await evaluate(`(async () => {
        const subtitles = await documentPictureInPicture.requestWindow({ width: 440, height: 170 });
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const width = subtitles.innerWidth;
        subtitles.close();
        return width;
    })()`);
    if (!(size > 200)) throw new Error(`The subtitle window did not open (width ${size})`);
    console.log('The app works:', await evaluate('navigator.userAgent'));
};

main().then(() => 0, (error) => { console.error(error); return 1; }).then((code) => { app.kill(); process.exit(code); });
