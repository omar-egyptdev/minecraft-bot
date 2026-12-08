'use strict';

const { classifyItem, PROTECTED_ITEMS } = require('./inventory');

const NEVER_DISCARD = new Set([
    'diamond', 'diamond_block', 'emerald', 'emerald_block',
    'enchanted_golden_apple', 'elytra', 'golden_apple',
    'nether_star', 'netherite_ingot', 'netherite_block',
    'netherite_scrap', 'totem_of_undying', 'beacon',
    'shulker_shell', 'heart_of_the_sea', 'nautilus_shell',
    'dragon_egg', 'echo_shard', 'disc_fragment_5'
]);
const FORBIDDEN_CATEGORIES = new Set(['armor', 'tool', 'weapon', 'projectile', 'potion']);

function validateDisposalRequest(itemName, count) {
    const name = String(itemName || '').trim().toLowerCase().replace(/^minecraft:/, '');
    if (!/^[a-z0-9_]+$/.test(name)) return { ok: false, reason: 'Specify an exact Minecraft item name.' };
    if (!Number.isInteger(count) || count < 1 || count > 64) return { ok: false, reason: 'Disposal count must be an integer from 1 to 64.' };
    const classification = classifyItem({ name });
    if (classification.isProtected || PROTECTED_ITEMS.has(name) || NEVER_DISCARD.has(name) ||
        FORBIDDEN_CATEGORIES.has(classification.category)) {
        return { ok: false, reason: 'That item is protected from disposal.' };
    }
    return { ok: true, itemName: name, count };
}

function findPlainStack(bot, name, count) {
    let candidate = null;
    for (let slot = 9; slot <= 44; slot++) {
        const item = bot?.inventory?.slots?.[slot];
        if (!item || item.name !== name) continue;
        if (item.nbt || item.components) return { ok: false, reason: 'NBT/component-bearing stacks are protected from generic disposal.' };
        if (!candidate && (Number(item.count) || 0) >= count) candidate = { item, slot };
    }
    return candidate
        ? { ok: true, ...candidate }
        : { ok: false, reason: 'No single plain stack contains the exact requested quantity.' };
}

function countItem(bot, name) {
    return (bot?.inventory?.slots || []).reduce((sum, item) =>
        sum + (item?.name === name ? Number(item.count) || 0 : 0), 0);
}

async function disposeInventoryItem(bot, request) {
    const checked = validateDisposalRequest(request?.itemName, request?.count);
    if (!checked.ok) return { ok: false, verified: false, reason: checked.reason };
    if (!bot?.inventory?.slots || typeof bot.toss !== 'function') {
        return { ok: false, verified: false, reason: 'Inventory disposal API is unavailable.' };
    }
    const registry = bot.registry || bot.mcData || bot.minecraftData || {};
    const definition = registry.itemsByName?.[checked.itemName];
    if (!definition || !Number.isInteger(definition.id)) {
        return { ok: false, verified: false, reason: 'The item is not present in the active item registry.' };
    }
    const stack = findPlainStack(bot, checked.itemName, checked.count);
    if (!stack.ok) return { ok: false, verified: false, reason: stack.reason };
    const before = countItem(bot, checked.itemName);
    try {
        await bot.toss(definition.id, stack.item.metadata ?? null, checked.count);
    } catch (error) {
        return { ok: false, verified: false, reason: 'Item disposal failed: ' + error.message };
    }
    const after = countItem(bot, checked.itemName);
    const removed = before - after;
    const verified = removed === checked.count;
    return {
        ok: verified,
        verified,
        itemName: checked.itemName,
        requested: checked.count,
        removed,
        reason: verified
            ? 'The exact requested item count was discarded and the inventory decrease was verified.'
            : 'Disposal call returned, but the exact inventory decrease could not be verified.'
    };
}

module.exports = { NEVER_DISCARD, validateDisposalRequest, disposeInventoryItem };
