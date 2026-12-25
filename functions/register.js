// Tells Discord about the slash commands and where to send them. Run it after deploying, and after changing a command:
//   firebase functions:secrets:access DISCORD_BOT_TOKEN --project PROJECT | node functions/register.js ADDRESS
// The token comes through the pipe, so it is never printed or stored.
const { readFileSync } = require('node:fs');
const { definitions } = require('./commands');
const { DISCORD } = require('./constants');
const { botClient } = require('./discord');

async function register(address, token) {
    if (!address?.startsWith('https://')) throw new Error('Pass the https address of the discord function.');
    if (!token) throw new Error('No bot token arrived through the pipe.');
    const bot = botClient(token);
    const app = await bot.getApp();
    if (app.id !== DISCORD.appId) throw new Error('This token belongs to a different Discord app.');
    // Discord checks the address right away and refuses it when the function does not answer correctly.
    await bot.setInteractionsAddress(address);
    const commands = await bot.setCommands(definitions);
    process.stdout.write(`Registered ${commands.map(({ name }) => `/${name}`).join(', ')} for ${app.name}.\n`);
}

register(process.argv[2], readFileSync(0, 'utf8').trim()).catch((failure) => {
    console.error(failure.message);
    process.exitCode = 1;
});
