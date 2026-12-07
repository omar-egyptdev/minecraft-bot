'use strict';

const { classifyItem, PROTECTED_ITEMS } = require('./inventory');

const FORBIDDEN_TRANSFER_CATEGORIES = new Set(['armor', 'tool', 'weapon', 'projectile', 'potion']);

function findNearbyContainer(bot, maxDistance = 4) {
    const registry = bot?.registry || bot?.mcData || bot?.minecraftData || {};
    const names = ['chest', 'trapped_chest', 'barrel'];
    const candidates = names.map(name => registry.blocksByName?.[name]?.id).filter(Number.isInteger);
    if (!candidates.length || typeof bot?.findBlock !== 'function') return null;
    const found = [];
    for (const id of candidates) {
        try {
            const block = bot.findBlock({ matching: id, maxDistance });
            if (block) found.push(block);
        } catch {}
    }
    found.sort((a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position));
    return found[0] || null;
}

function countInventoryItem(bot, name) {
    return (bot?.inventory?.slots || []).reduce((sum, item) =>
        sum + (item?.name === name ? Number(item.count) || 0 : 0), 0);
}

function validateTransferRequest(direction, itemName, count) {
    const name = String(itemName || '').trim().toLowerCase().replace(/^minecraft:/, '');
    if (!['deposit', 'withdraw'].includes(direction)) return { ok: false, reason: 'Transfer direction must be deposit or withdraw.' };
    if (!/^[a-z0-9_]+$/.test(name)) return { ok: false, reason: 'Specify an exact Minecraft item name.' };
    if (!Number.isInteger(count) || count < 1 || count > 64) return { ok: false, reason: 'Transfer count must be an integer from 1 to 64.' };
    const classification = classifyItem({ name });
    if (!classification.name || classification.category === 'unknown' || classification.isProtected ||
        PROTECTED_ITEMS.has(name) || FORBIDDEN_TRANSFER_CATEGORIES.has(classification.category)) {
        return { ok: false, reason: 'That item category is protected from automatic chest transfer.' };
    }
    return { ok: true, direction, itemName: name, count };
}

async function executeChestTransfer(bot, request) {
    const checked = validateTransferRequest(request?.direction, request?.itemName, request?.count);
    if (!checked.ok) return { ok: false, verified: false, reason: checked.reason };
    if (!bot?.entity || !bot?.inventory?.slots || typeof bot.openContainer !== 'function') {
        return { ok: false, verified: false, reason: 'Container or inventory APIs are unavailable.' };
    }
    const block = findNearbyContainer(bot, 4);
    if (!block) return { ok: false, verified: false, reason: 'No chest, trapped chest, or barrel is visible within 4 blocks.' };

    const registry = bot.registry || bot.mcData || bot.minecraftData || {};
    const definition = registry.itemsByName?.[checked.itemName];
    if (!definition || !Number.isInteger(definition.id)) {
        return { ok: false, verified: false, reason: 'The item is not present in the active item registry.' };
    }
    if (checked.direction === 'deposit' && countInventoryItem(bot, checked.itemName) < checked.count) {
        return { ok: false, verified: false, reason: 'Not enough matching items are in the bot inventory.' };
    }

    let container;
    try {
        container = await bot.openContainer(block);
        const contents = typeof container.containerItems === 'function' ? container.containerItems() : [];
        const matching = contents.find(item => item?.name === checked.itemName);
        if (checked.direction === 'withdraw' && (!matching || matching.count < checked.count)) {
            return { ok: false, verified: false, reason: 'The nearby container does not hold the requested quantity.' };
        }
        const before = countInventoryItem(bot, checked.itemName);
        if (checked.direction === 'withdraw') {
            await container.withdraw(definition.id, null, checked.count);
        } else {
            await container.deposit(definition.id, null, checked.count);
        }
        const after = countInventoryItem(bot, checked.itemName);
        const delta = checked.direction === 'withdraw' ? after - before : before - after;
        const verified = delta === checked.count;
        return {
            ok: verified,
            verified,
            direction: checked.direction,
            itemName: checked.itemName,
            count: checked.count,
            transferred: delta,
            reason: verified
                ? 'Chest transfer completed and the player inventory change was verified.'
                : 'Container action returned, but the exact inventory change could not be verified.'
        };
    } catch (error) {
        return { ok: false, verified: false, reason: 'Chest transfer failed: ' + error.message };
    } finally {
        if (container && typeof container.close === 'function') {
            try { container.close(); } catch {}
        }
    }
}

module.exports = { findNearbyContainer, validateTransferRequest, executeChestTransfer, countInventoryItem };
