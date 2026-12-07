'use strict';

const { recommendEquipment } = require('./inventory');

const DESTINATION_BY_ROLE = Object.freeze({
    head: 'head',
    torso: 'torso',
    legs: 'legs',
    feet: 'feet',
    pickaxe: 'hand',
    axe: 'hand',
    shovel: 'hand',
    hoe: 'hand',
});

function isExplicitEquipRequest(message) {
    const content = String(message || '').trim();
    if (/^(?:what|which|why|when|where|how)\b/i.test(content)) return false;
    if (/\b(?:don't|do not|dont|never)\s+(?:equip|wear|put on|switch to)\b/i.test(content)) return false;
    return /^(?:please\s+)?(?:equip|wear|put on|switch to)\b/i.test(content) ||
        /\b(?:can|could) you\s+(?:please\s+)?(?:equip|wear|put on|switch to)\b/i.test(content) ||
        /\bI want you to\s+(?:equip|wear|put on|switch to)\b/i.test(content);
}

function findInventoryItemAt(bot, slot) {
    if (typeof bot?.inventory?.items === 'function') {
        const item = bot.inventory.items().find(entry => entry && entry.slot === slot);
        if (item) return item;
    }
    const item = bot?.inventory?.slots?.[slot];
    return item ? { ...item, slot } : null;
}

function getEquippedItem(bot, destination) {
    if (destination === 'hand') {
        if (typeof bot?.updateHeldItem === 'function') {
            try { bot.updateHeldItem(); } catch {}
        }
        return bot?.heldItem || null;
    }
    const slot = typeof bot?.getEquipmentDestSlot === 'function'
        ? bot.getEquipmentDestSlot(destination)
        : ({ head: 5, torso: 6, legs: 7, feet: 8 }[destination]);
    return Number.isInteger(slot) ? (bot?.inventory?.slots?.[slot] || null) : null;
}

function recommendHelpEquipment(items) {
    const all = recommendEquipment(items);
    const result = {};
    for (const role of ['head', 'torso', 'legs', 'feet', 'pickaxe', 'axe', 'shovel', 'hoe']) {
        result[role] = all[role] || null;
    }
    return result;
}

async function equipBestItem(bot, role) {
    let destination = DESTINATION_BY_ROLE[role];
    if (role === 'shield' && typeof bot?.getEquipmentDestSlot === 'function') {
        try {
            if (Number.isInteger(bot.getEquipmentDestSlot('off-hand'))) destination = 'off-hand';
        } catch {}
    }
    if (!destination) return { ok: false, verified: false, reason: 'Unsupported equipment role.' };
    if (!bot?.entity || !bot?.inventory?.slots || typeof bot.equip !== 'function') {
        return { ok: false, verified: false, reason: 'Equipment APIs are unavailable.' };
    }

    const items = [];
    for (let slot = 5; slot < bot.inventory.slots.length; slot++) {
        const item = bot.inventory.slots[slot];
        if (item) items.push({ ...item, slot });
    }
    const recommendation = recommendEquipment(items)[role];
    if (!recommendation) {
        return { ok: false, verified: false, role, destination, reason: 'No matching item is available.' };
    }

    const currentlyEquipped = getEquippedItem(bot, destination);
    if (currentlyEquipped && currentlyEquipped.name === recommendation.name) {
        return { ok: true, verified: true, alreadyEquipped: true, role, destination, item: recommendation.name };
    }

    const item = findInventoryItemAt(bot, recommendation.slot);
    if (!item || item.name !== recommendation.name) {
        return { ok: false, verified: false, role, destination, reason: 'The recommended inventory slot changed; refresh the inventory snapshot.' };
    }

    try {
        await bot.equip(item, destination);
        const equipped = getEquippedItem(bot, destination);
        const verified = Boolean(equipped && equipped.name === item.name);
        return {
            ok: verified,
            verified,
            alreadyEquipped: false,
            role,
            destination,
            item: item.name,
            reason: verified ? 'Equipment change verified in the bot inventory.' : 'Equip call returned but the destination slot did not contain the requested item.'
        };
    } catch (error) {
        return { ok: false, verified: false, role, destination, item: item.name, reason: error.message };
    }
}

module.exports = { DESTINATION_BY_ROLE, equipBestItem, getEquippedItem, isExplicitEquipRequest, recommendHelpEquipment };
