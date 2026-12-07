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


const CATEGORY_ORDER = Object.freeze({
    food: 0, tool: 1, armor: 2, block: 3, potion: 4, projectile: 5,
    weapon: 6, other: 7, unknown: 8
});

function compareInventoryItems(a, b) {
    const category = (CATEGORY_ORDER[a.category] ?? 99) - (CATEGORY_ORDER[b.category] ?? 99);
    return category || String(a.name).localeCompare(String(b.name)) ||
        (Number(a.type) || 0) - (Number(b.type) || 0);
}

function planInventorySorting(snapshot) {
    if (!snapshot || snapshot.available !== true || !Array.isArray(snapshot.items)) {
        return { available: false, sortable: false, reason: 'Inventory snapshot is unavailable.' };
    }
    const bySlot = new Map(snapshot.items.map(item => [item.slot, item]));
    const movableSlots = [];
    for (let slot = 9; slot <= 35; slot++) {
        const item = bySlot.get(slot);
        if (!item || !item.protected) movableSlots.push(slot);
    }
    const entries = movableSlots.map(slot => bySlot.get(slot)).filter(Boolean)
        .sort(compareInventoryItems);
    const target = new Map();
    entries.forEach((item, index) => target.set(movableSlots[index], {
        name: item.name, count: item.count, category: item.category
    }));
    const changed = movableSlots.some((slot, index) => {
        const current = bySlot.get(slot);
        const desired = entries[index];
        return (current?.name || null) !== (desired?.name || null) ||
            (current?.count || 0) !== (desired?.count || 0);
    });
    return {
        available: true,
        sortable: changed,
        movableSlots,
        protectedSlots: snapshot.items.filter(item => item.protected && item.slot >= 9 && item.slot <= 35)
            .map(item => ({ slot: item.slot, name: item.name, count: item.count })),
        targetOrder: entries.map(item => ({ name: item.name, count: item.count, category: item.category })),
        requiresEmptyTemporarySlot: changed,
        actionsTaken: false
    };
}

async function sortInventorySafely(bot) {
    const slots = bot?.inventory?.slots;
    if (!Array.isArray(slots) || typeof bot.moveSlotItem !== 'function') {
        return { ok: false, verified: false, reason: 'Safe inventory movement APIs are unavailable.' };
    }
    const snapshot = require('./inventory').createInventorySnapshot(bot);
    const plan = planInventorySorting(snapshot);
    if (!plan.available) return { ok: false, verified: false, reason: plan.reason };
    if (!plan.sortable) return { ok: true, verified: true, moved: 0, reason: 'Inventory is already in the requested category/name order.' };

    const temporarySlot = [];
    for (let slot = 9; slot <= 35; slot++) {
        if (!slots[slot]) temporarySlot.push(slot);
    }
    if (!temporarySlot.length) {
        return { ok: false, verified: false, reason: 'No empty main-inventory slot is available as a safe swap buffer. Nothing was moved.' };
    }
    const buffer = temporarySlot[0];
    const movableSlots = plan.movableSlots;
    const original = new Map(movableSlots.map(slot => [slot, slots[slot] ? {
        name: slots[slot].name, count: slots[slot].count, type: slots[slot].type
    } : null]));
    const desired = plan.targetOrder;
    const moves = [];
    const same = (a, b) => (!a && !b) || Boolean(a && b && a.name === b.name &&
        a.count === b.count && (a.type === undefined || b.type === undefined || a.type === b.type));
    const matches = (slot, expected) => same(slots[slot] ? {
        name: slots[slot].name, count: slots[slot].count, type: slots[slot].type
    } : null, expected);

    async function move(from, to, expectedAtDestination) {
        await bot.moveSlotItem(from, to);
        if (!matches(to, expectedAtDestination) || slots[from]) {
            throw new Error('Inventory move could not be verified; stopped before further changes.');
        }
        moves.push({ from, to });
    }

    try {
        for (let index = 0; index < movableSlots.length; index++) {
            const targetSlot = movableSlots[index];
            const expected = desired[index] || null;
            if (matches(targetSlot, expected)) continue;
            if (!expected) {
                const sourceSlot = movableSlots.slice(index + 1).find(slot => matches(slot, null) === false &&
                    slots[slot]?.name === undefined);
                if (!sourceSlot) continue;
            }
            const sourceSlot = movableSlots.slice(index + 1).find(slot => {
                const item = slots[slot];
                return expected && item && item.name === expected.name && item.count === expected.count &&
                    (expected.type === undefined || item.type === expected.type);
            });
            if (!sourceSlot) {
                if (!expected && !slots[targetSlot]) continue;
                throw new Error('The expected sorted stack could not be located; no further moves were made.');
            }
            const sourceItem = slots[sourceSlot];
            const targetItem = slots[targetSlot];
            if (targetItem) {
                if (slots[buffer]) throw new Error('Temporary inventory buffer is no longer empty.');
                await move(targetSlot, buffer, { name: targetItem.name, count: targetItem.count, type: targetItem.type });
                await move(sourceSlot, targetSlot, { name: sourceItem.name, count: sourceItem.count, type: sourceItem.type });
                await move(buffer, sourceSlot, { name: targetItem.name, count: targetItem.count, type: targetItem.type });
            } else {
                await move(sourceSlot, targetSlot, { name: sourceItem.name, count: sourceItem.count, type: sourceItem.type });
            }
        }
    } catch (error) {
        return { ok: false, verified: false, moved: moves.length, moves, reason: error.message };
    }

    const verified = desired.every((expected, index) => {
        const slot = movableSlots[index];
        const actual = slots[slot];
        return expected
            ? Boolean(actual && actual.name === expected.name && actual.count === expected.count)
            : !actual;
    });
    return {
        ok: verified,
        verified,
        moved: moves.length,
        moves,
        protectedSlotsUnchanged: plan.protectedSlots.every(item =>
            slots[item.slot]?.name === item.name && slots[item.slot]?.count === item.count),
        reason: verified
            ? 'Ordinary main-inventory stacks were sorted by category and name. Protected stacks, armor, and hotbar were left untouched.'
            : 'Sorting stopped because the final inventory order could not be verified.'
    };
}

module.exports = { planInventoryOrganization, moveCommonFoodToHotbar, isExplicitFoodOrganizationRequest, planInventorySorting, sortInventorySafely };
