'use strict';

function planInventoryOrganization(snapshot) {
    if (!snapshot || snapshot.available !== true || !Array.isArray(snapshot.items)) {
        return { available: false, reason: 'Inventory snapshot is unavailable.' };
    }

    const byName = new Map();
    const byCategory = {};
    for (const item of snapshot.items) {
        if (!item || typeof item.name !== 'string') continue;
        const name = item.name;
        const count = Number.isFinite(item.count) ? item.count : 0;
        if (!byName.has(name)) byName.set(name, { name, totalCount: 0, stacks: [] });
        const entry = byName.get(name);
        entry.totalCount += count;
        entry.stacks.push({ slot: item.slot, count });
        const category = item.category || 'other';
        if (!byCategory[category]) byCategory[category] = [];
        byCategory[category].push({ name, count, slot: item.slot });
    }

    const duplicateStacks = [...byName.values()]
        .filter(entry => entry.stacks.length > 1)
        .map(entry => ({ ...entry, stacks: entry.stacks.slice() }));

    const foodOutsideHotbar = snapshot.items
        .filter(item => item.isCommonFood && item.slot >= 9 && item.slot <= 35)
        .map(item => ({ name: item.name, count: item.count, slot: item.slot }));

    const protectedItems = snapshot.items
        .filter(item => item.protected)
        .map(item => ({ name: item.name, count: item.count, slot: item.slot }));

    const suggestions = [];
    if (foodOutsideHotbar.length) {
        suggestions.push({
            type: 'hotbar_food',
            items: foodOutsideHotbar,
            message: 'Consider moving common food to the hotbar for easier survival access.'
        });
    }
    if (duplicateStacks.length) {
        suggestions.push({
            type: 'duplicate_stacks',
            items: duplicateStacks.map(item => item.name),
            message: 'Some item types occupy multiple stacks; consolidation may free slots.'
        });
    }
    if (protectedItems.length) {
        suggestions.push({
            type: 'protect_valuables',
            items: protectedItems.map(item => item.name),
            message: 'Keep valuable items protected; this planner will never drop them.'
        });
    }

    for (const items of Object.values(byCategory)) {
        items.sort((a, b) => a.name.localeCompare(b.name) || (a.slot ?? 0) - (b.slot ?? 0));
    }

    return {
        available: true,
        itemStacks: snapshot.itemStacks,
        totalItems: snapshot.totalItems,
        emptySlots: snapshot.emptySlots ?? null,
        categories: byCategory,
        duplicateStacks,
        foodOutsideHotbar,
        protectedItems,
        suggestions,
        actionsTaken: false
    };
}



const { COMMON_FOOD, PROTECTED_ITEMS } = require('./inventory');

async function moveCommonFoodToHotbar(bot) {
    const slots = bot?.inventory?.slots;
    if (!Array.isArray(slots) || typeof bot.moveSlotItem !== 'function') {
        return { ok: false, verified: false, reason: 'Inventory movement APIs are unavailable.' };
    }

    const sourceSlot = slots.findIndex((item, slot) =>
        slot >= 9 && slot <= 35 && item &&
        COMMON_FOOD.has(String(item.name || '').toLowerCase()) &&
        !PROTECTED_ITEMS.has(String(item.name || '').toLowerCase())
    );
    if (sourceSlot < 0) {
        return { ok: false, verified: false, reason: 'No ordinary food stack is available in the main inventory.' };
    }

    let destinationSlot = -1;
    for (let slot = 36; slot <= 44 && slot < slots.length; slot++) {
        if (!slots[slot]) {
            destinationSlot = slot;
            break;
        }
    }
    if (destinationSlot < 0) {
        return { ok: false, verified: false, reason: 'The hotbar has no empty slot. No items were swapped or dropped.' };
    }

    const sourceBefore = slots[sourceSlot];
    const expected = {
        name: sourceBefore.name,
        type: sourceBefore.type,
        count: sourceBefore.count
    };

    try {
        await bot.moveSlotItem(sourceSlot, destinationSlot);
    } catch (error) {
        return { ok: false, verified: false, reason: 'Inventory move failed: ' + error.message };
    }

    const moved = slots[destinationSlot];
    const sourceCleared = !slots[sourceSlot];
    const verified = Boolean(
        sourceCleared && moved &&
        moved.name === expected.name &&
        moved.count === expected.count &&
        (expected.type === undefined || moved.type === expected.type)
    );

    return {
        ok: verified,
        verified,
        sourceSlot,
        destinationSlot,
        item: expected.name,
        count: expected.count,
        reason: verified
            ? 'Moved one ordinary food stack into an empty hotbar slot and verified both slots.'
            : 'Move call completed, but the inventory slot changes could not be verified.'
    };
}

function isExplicitFoodOrganizationRequest(message) {
    const content = String(message || '').trim();
    if (/\b(?:don't|do not|dont|never)\s+(?:move|put|organize|organise)\b/i.test(content)) return false;
    return /\b(?:move|put|organize|organise)\b.*\bfood\b.*\bhotbar\b/i.test(content) ||
        /\bfood\b.*\bhotbar\b.*\b(?:move|put|organize|organise)\b/i.test(content);
}

module.exports = { planInventoryOrganization, moveCommonFoodToHotbar, isExplicitFoodOrganizationRequest };
