'use strict';

const { recommendEquipment } = require('./inventory');

const DESTINATION_BY_ROLE = Object.freeze({
    head: 'head',
    torso: 'torso',
    legs: 'legs',
    feet: 'feet',
    sword: 'hand',
    pickaxe: 'hand',
    axe: 'hand',
    shovel: 'hand',
    hoe: 'hand',
    bow: 'hand',
    shield: 'hand'
});

function findInventoryItemAt(bot, slot) {
    const item = bot?.inventory?.slots?.[slot];
    return item || null;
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

async function equipBestItem(bot, role) {
    const destination = DESTINATION_BY_ROLE[role];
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

    const item = findInventoryItemAt(bot, recommendation.slot);
    if (!item || item.name !== recommendation.name) {
        return { ok: false, verified: false, role, destination, reason: 'The recommended inventory slot changed; refresh the inventory snapshot.' };
    }

    const currentlyEquipped = getEquippedItem(bot, destination);
    if (currentlyEquipped && currentlyEquipped.name === item.name &&
        (destination !== 'hand' || currentlyEquipped.slot === item.slot)) {
        return { ok: true, verified: true, alreadyEquipped: true, role, destination, item: item.name };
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

module.exports = { DESTINATION_BY_ROLE, equipBestItem, getEquippedItem };
