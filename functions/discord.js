const { createPublicKey, verify } = require('node:crypto');
const { BOT, DISCORD } = require('./constants');

// Ed25519 public keys need this standard header before Node can read them.
const KEY_HEADER = Buffer.from('302a300506032b6570032100', 'hex');
const HEX_KEY = /^[0-9a-f]{64}$/i;
const HEX_SIGNATURE = /^[0-9a-f]{128}$/i;

class DiscordError extends Error {
    constructor(status, code) {
        super(`Discord answered ${status} (code ${code ?? 'none'})`);
        this.name = 'DiscordError';
        this.status = status;
        this.code = code;
    }
}

// Proves that Discord sent this request, and that it is recent.
function isFromDiscord({ publicKey, signature, timestamp, body, now }) {
    if (!HEX_KEY.test(publicKey) || !HEX_SIGNATURE.test(signature ?? '') || !/^\d{1,12}$/.test(timestamp ?? '')) return false;
    if (Math.abs(now / 1000 - Number(timestamp)) > DISCORD.maxAgeSeconds) return false;
    const key = createPublicKey({ key: Buffer.concat([KEY_HEADER, Buffer.from(publicKey, 'hex')]), format: 'der', type: 'spki' });
    return verify(null, Buffer.concat([Buffer.from(timestamp), body]), key, Buffer.from(signature, 'hex'));
}

async function request(method, path, body, token) {
    const response = await fetch(`${DISCORD.api}${path}`, {
        method,
        headers: {
            ...(body !== undefined && { 'Content-Type': 'application/json' }),
            ...(token !== undefined && { Authorization: `Bot ${token}` }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(BOT.requestTimeoutMs),
    });
    const text = await response.text();
    let data = null;
    try {
        data = text ? JSON.parse(text) : null;
    } catch (failure) {
        if (!(failure instanceof SyntaxError) || response.ok) throw failure;
    }
    if (!response.ok) throw new DiscordError(response.status, data?.code);
    return data;
}

// Calls Discord as the bot.
const botClient = (token) => ({
    sendMessage: (channelId, message) => request('POST', `/channels/${channelId}/messages`, message, token),
    editMessage: (channelId, messageId, message) => request('PATCH', `/channels/${channelId}/messages/${messageId}`, message, token),
    // Fails with 404 once the person has left the server.
    getMember: (guildId, userId) => request('GET', `/guilds/${guildId}/members/${userId}`, undefined, token),
    getGuild: (guildId) => request('GET', `/guilds/${guildId}`, undefined, token),
    createEvent: (guildId, event) => request('POST', `/guilds/${guildId}/scheduled-events`, event, token),
    getApp: () => request('GET', '/applications/@me', undefined, token),
    setInteractionsAddress: (address) => request('PATCH', '/applications/@me', { interactions_endpoint_url: address }, token),
    setCommands: (commands) => request('PUT', `/applications/${DISCORD.appId}/commands`, commands, token),
});

// The interaction's own token authorizes these, so they need no bot token.
const answerNow = ({ id, token }, reply) => request('POST', `/interactions/${id}/${token}/callback`, reply);
const editAnswer = ({ token }, message) => request('PATCH', `/webhooks/${DISCORD.appId}/${token}/messages/@original`, message);

module.exports = { DiscordError, answerNow, botClient, editAnswer, isFromDiscord };
