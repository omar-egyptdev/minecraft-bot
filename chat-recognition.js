'use strict';

function stripMinecraftFormatting(value) {
    return String(value ?? '')
        .replace(/§x(?:§[0-9a-f]){6}/gi, '')
        .replace(/§[0-9a-fk-or]/gi, '');
}

function buildOwnerPrefixPatterns(ownerUsername) {
    // Minecraft usernames contain only letters, digits, and underscores.
    if (!/^[A-Za-z0-9_]{3,16}$/.test(String(ownerUsername ?? ''))) return null;

    const owner = String(ownerUsername);
    const tags = '(?:\\[[^\\]\\r\\n]{1,32}\\]\\s*)*';
    const separator = '[:：>»→➜▸▶]';
    return {
        owner: new RegExp('^\\s*' + tags + owner + '\\s*' + separator + '\\s*(.+?)\\s*$', 'i'),
        party: new RegExp('^\\s*Party\\s*[▸▶>»➜→:-]\\s*' + tags + owner + '\\s*' + separator + '\\s*(.+?)\\s*$', 'i')
    };
}

function extractOwnerCommand(message, ownerUsername) {
    if (typeof message !== 'string' || !message || message.length > 2048) return null;
    if (/[\\r\\n]/.test(message)) return null;

    const patterns = buildOwnerPrefixPatterns(ownerUsername);
    if (!patterns) return null;

    const text = stripMinecraftFormatting(message);
    const match = text.match(patterns.party) || text.match(patterns.owner);
    if (!match || !match[1]) return null;

    const command = match[1].trim();
    if (!command || command.length > 500) return null;
    return command;
}

function isOwnerPartyInvite(message, ownerUsername) {
    if (typeof message !== 'string' || !message || message.length > 2048) return false;
    if (!/^[A-Za-z0-9_]{3,16}$/.test(String(ownerUsername ?? ''))) return false;

    const owner = String(ownerUsername);
    const tags = '(?:\\[[^\\]\\r\\n]{1,32}\\]\\s*)*';
    const pattern = new RegExp('^\\s*' + tags + owner + '\\s+invited you to a party[.!]?\\s*$', 'i');
    return pattern.test(stripMinecraftFormatting(message));
}

module.exports = { stripMinecraftFormatting, extractOwnerCommand, isOwnerPartyInvite };
