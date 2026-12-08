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

function findPlainInventoryStack(bot, name, count) {
    let candidate = null;
    for (let slot = 9; slot <= 44; slot++) {
        const item = bot?.inventory?.slots?.[slot];
        if (!item || item.name !== name) continue;
        if (item.nbt || item.components) return { ok: false, reason: 'NBT/component-bearing stacks require a more specific transfer workflow and are refused.' };
        if (!candidate && (Number(item.count) || 0) >= count) candidate = { item, slot };
    }
    return candidate
        ? { ok: true, ...candidate }
        : { ok: false, reason: 'No single plain stack contains the exact requested quantity.' };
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
    const depositStack = checked.direction === 'deposit'
        ? findPlainInventoryStack(bot, checked.itemName, checked.count)
        : null;
    if (depositStack && !depositStack.ok) return { ok: false, verified: false, reason: depositStack.reason };

    let container;
    try {
        container = await bot.openContainer(block);
        const contents = typeof container.containerItems === 'function' ? container.containerItems() : [];
        const matchingStacks = contents.filter(item => item?.name === checked.itemName);
        if (checked.direction === 'withdraw' && matchingStacks.some(item => item.nbt || item.components)) {
            return { ok: false, verified: false, reason: 'NBT/component-bearing chest stacks require a more specific transfer workflow and are refused.' };
        }
        const matching = matchingStacks.find(item => (Number(item.count) || 0) >= checked.count);
        if (checked.direction === 'withdraw' && !matching) {
            return { ok: false, verified: false, reason: 'No single plain stack in the nearby container holds the requested quantity.' };
        }
        const before = countInventoryItem(bot, checked.itemName);
        if (checked.direction === 'withdraw') {
            await container.withdraw(definition.id, matching.metadata ?? null, checked.count);
        } else {
            await container.deposit(definition.id, depositStack.item.metadata ?? null, checked.count);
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
