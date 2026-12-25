const { BOT, RELEASE } = require('./constants');
const { releaseCard, say } = require('./messages');

// The published app, or null before the first upload. desktop/publish.ps1 stores the version with the ZIP.
async function findRelease(load = fetch) {
    const response = await load(RELEASE.file, { signal: AbortSignal.timeout(BOT.requestTimeoutMs) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Firebase Storage answered ${response.status}`);
    const { metadata } = await response.json();
    const version = Number(metadata?.version);
    if (!Number.isInteger(version) || version < 1) throw new Error('The published ZIP has no version');
    return { version, address: `${RELEASE.file}?alt=media` };
}

async function link() {
    const release = await findRelease();
    return release === null ? say('No version has been published yet.') : releaseCard(release);
}

module.exports = { findRelease, link };
