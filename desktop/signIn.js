const { shell } = require('electron');
const { Buffer } = require('node:buffer');
const crypto = require('node:crypto');
const http = require('node:http');

const TIMEOUT = 5 * 60_000;
const MAX_BODY = 32 * 1024;

let giveUp = null;

/**
 * Google sign-in in the reader's own browser. The site's page there posts Google's tokens to a server that listens
 * only on this computer, only for this sign-in, and only accepts them with the code it was opened with.
 * Resolves to null when nothing came back in time or a newer sign-in took over.
 */
const signInInBrowser = (home) => new Promise((resolve, reject) => {
    giveUp?.();
    const state = crypto.randomBytes(32).toString('hex');
    const server = http.createServer((request, response) => {
        const refuse = (status) => response.writeHead(status, { Connection: 'close' }).end();
        // The host check keeps out other sites' names pointed at this computer
        if (request.method !== 'POST' || request.url !== '/' || request.headers.host !== `127.0.0.1:${server.address()?.port}`) return refuse(404);
        const chunks = [];
        let size = 0;
        request.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX_BODY) request.destroy();
            else chunks.push(chunk);
        });
        request.on('end', () => {
            const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
            if (form.get('state') !== state || !form.get('idToken')) return refuse(403);
            response.writeHead(303, { Location: `${home}/masaustu-giris#tamam`, 'Cache-Control': 'no-store', Connection: 'close' }).end();
            finish({ idToken: form.get('idToken'), accessToken: form.get('accessToken') ?? '' });
        });
    });
    const finish = (tokens) => {
        clearTimeout(timer);
        if (giveUp === cancel) giveUp = null;
        server.close();
        resolve(tokens);
    };
    const cancel = () => finish(null);
    const timer = setTimeout(cancel, TIMEOUT);
    giveUp = cancel;
    server.on('error', (error) => { cancel(); reject(error); });
    server.listen(0, '127.0.0.1', () => {
        shell.openExternal(`${home}/masaustu-giris#port=${server.address().port}&state=${state}`).catch((error) => {
            console.error('Could not open the browser:', error);
            cancel();
        });
    });
});

module.exports = { signInInBrowser };
