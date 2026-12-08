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


const FIXED_SORT_CATEGORIES = new Set(['armor', 'tool', 'weapon', 'projectile', 'potion']);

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
        if (!item || (!item.protected && !FIXED_SORT_CATEGORIES.has(item.category))) movableSlots.push(slot);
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
        targetOrder: entries.map(item => ({ name: item.name, count: item.count, category: item.category, ...(Number.isInteger(item.type) ? { type: item.type } : {}), ...(Number.isInteger(item.metadata) ? { metadata: item.metadata } : {}) })),
        requiresEmptyTemporarySlot: changed,
        actionsTaken: false
    };
}

function inventoryIdentity(item) {
    return [
        item?.name || '',
        item?.type ?? '',
        item?.metadata ?? '',
        item?.nbt ? JSON.stringify(item.nbt) : '',
        item?.components ? JSON.stringify(item.components) : ''
    ].join('|');
}

async function consolidateInventoryStacks(bot) {
    const slots = bot?.inventory?.slots;
    if (!Array.isArray(slots)) return { available: false, merged: 0, reason: 'Inventory slots are unavailable.' };
    if (typeof bot.transfer !== 'function') {
        return { available: false, merged: 0, reason: 'The installed client does not expose the range-transfer API; stacks were not merged.' };
    }
    let merged = 0;
    for (let sourceSlot = 35; sourceSlot >= 10; sourceSlot--) {
        const source = slots[sourceSlot];
        if (!source || !source.name) continue;
        const classification = require('./inventory').classifyItem(source);
        if (!Number.isInteger(source.type) || sourceSlot < 9 || source.protected || classification.isProtected ||
            FIXED_SORT_CATEGORIES.has(classification.category)) continue;
        const identity = inventoryIdentity(source);
        const earlier = [];
        for (let slot = 9; slot < sourceSlot; slot++) {
            const destination = slots[slot];
            if (destination && inventoryIdentity(destination) === identity) earlier.push(destination);
        }
        if (!earlier.length) continue;
        const stackLimit = Number.isInteger(source.stackSize) && source.stackSize > 0 ? source.stackSize : 64;
        const capacity = earlier.reduce((sum, item) =>
            sum + Math.max(0, stackLimit - (Number(item.count) || 0)), 0);
        const amount = Math.min(Number(source.count) || 0, capacity);
        if (amount < 1) continue;

        const beforeSource = Number(source.count) || 0;
        const beforeEarlier = earlier.reduce((sum, item) => sum + (Number(item.count) || 0), 0);
        const beforeTotal = slots.slice(9, 36).filter(item => item && inventoryIdentity(item) === identity)
            .reduce((sum, item) => sum + (Number(item.count) || 0), 0);
        try {
            await bot.transfer({
                itemType: source.type,
                metadata: source.metadata ?? null,
                sourceStart: sourceSlot,
                sourceEnd: sourceSlot + 1,
                destStart: 9,
                destEnd: sourceSlot,
                count: amount,
                nbt: source.nbt ?? null
            });
        } catch (error) {
            return { available: true, ok: false, merged, reason: 'Stack consolidation failed: ' + error.message };
        }
        const afterSource = slots[sourceSlot] ? Number(slots[sourceSlot].count) || 0 : 0;
        const afterEarlier = slots.slice(9, sourceSlot).filter(item => item && inventoryIdentity(item) === identity)
            .reduce((sum, item) => sum + (Number(item.count) || 0), 0);
        const afterTotal = slots.slice(9, 36).filter(item => item && inventoryIdentity(item) === identity)
            .reduce((sum, item) => sum + (Number(item.count) || 0), 0);
        if (beforeSource - afterSource !== amount ||
            afterEarlier - beforeEarlier !== amount ||
            afterTotal !== beforeTotal) {
            return { available: true, ok: false, merged, reason: 'Stack consolidation postcondition failed; stopped without further transfers.' };
        }
        merged += amount;
    }
    return { available: true, ok: true, merged, reason: merged
        ? 'Matching ordinary stacks were consolidated and total item counts were preserved.'
        : 'No compatible partial stacks were available to consolidate.' };
}

async function sortInventorySafely(bot) {
    const slots = bot?.inventory?.slots;
    if (!Array.isArray(slots)) {
        return { ok: false, verified: false, reason: 'Inventory slots are unavailable.' };
    }
    const snapshot = require('./inventory').createInventorySnapshot(bot);
    const plan = planInventorySorting(snapshot);
    if (!plan.available) return { ok: false, verified: false, reason: plan.reason };
    if (!plan.sortable) {
        const consolidation = await consolidateInventoryStacks(bot);
        return {
            ok: consolidation.ok !== false,
            verified: consolidation.ok !== false,
            moved: 0,
            consolidation,
            reason: consolidation.ok === false ? consolidation.reason : 'Inventory order is already correct; compatible stacks were consolidated when supported.'
        };
    }

    if (typeof bot.moveSlotItem !== 'function') {
        return { ok: false, verified: false, reason: 'Safe inventory movement API is unavailable for the required sort.' };
    }
    const movableSlots = plan.movableSlots;
    const desired = plan.targetOrder;
    const moves = [];
    const same = (actual, expected) => (!actual && !expected) || Boolean(actual && expected &&
        actual.name === expected.name && actual.count === expected.count &&
        (expected.type === undefined || actual.type === expected.type) &&
        (expected.metadata === undefined || actual.metadata === expected.metadata));
    async function move(from, to, expected) {
        await bot.moveSlotItem(from, to);
        const actual = slots[to] ? { name: slots[to].name, count: slots[to].count, type: slots[to].type, metadata: slots[to].metadata } : null;
        if (!same(actual, expected) || slots[from]) {
            throw new Error('Inventory move could not be verified; stopped before further changes.');
        }
        moves.push({ from, to });
    }

    try {
        for (let index = 0; index < desired.length; index++) {
            const targetSlot = movableSlots[index];
            const expected = desired[index];
            const targetItem = slots[targetSlot];
            if (same(targetItem, expected)) continue;
            const sourceSlot = movableSlots.slice(index + 1).find(slot => {
                const item = slots[slot];
                return item && item.name === expected.name && item.count === expected.count &&
                    (expected.type === undefined || item.type === expected.type) &&
                    (expected.metadata === undefined || item.metadata === expected.metadata);
            });
            if (sourceSlot === undefined) {
                throw new Error('The expected sorted stack could not be located; sorting stopped.');
            }
            const sourceItem = slots[sourceSlot];
            const sourceExpected = { name: sourceItem.name, count: sourceItem.count, type: sourceItem.type, metadata: sourceItem.metadata };
            if (!targetItem) {
                await move(sourceSlot, targetSlot, sourceExpected);
            } else {
                const buffer = movableSlots.find(slot => slot !== targetSlot && slot !== sourceSlot && !slots[slot]);
                if (buffer === undefined) {
                    throw new Error('No empty main-inventory slot is available as a safe swap buffer. Nothing further was moved.');
                }
                const targetExpected = { name: targetItem.name, count: targetItem.count, type: targetItem.type, metadata: targetItem.metadata };
                await move(targetSlot, buffer, targetExpected);
                await move(sourceSlot, targetSlot, sourceExpected);
                await move(buffer, sourceSlot, targetExpected);
            }
        }
    } catch (error) {
        return { ok: false, verified: false, moved: moves.length, moves, reason: error.message };
    }

    const verified = desired.every((expected, index) => {
        const actual = slots[movableSlots[index]];
        return Boolean(actual && actual.name === expected.name && actual.count === expected.count &&
            (expected.type === undefined || actual.type === expected.type) &&
            (expected.metadata === undefined || actual.metadata === expected.metadata));
    }) && movableSlots.slice(desired.length).every(slot => !slots[slot]);
    const protectedSlotsUnchanged = plan.protectedSlots.every(item =>
        slots[item.slot]?.name === item.name && slots[item.slot]?.count === item.count);
    if (!verified || !protectedSlotsUnchanged) {
        return { ok: false, verified: false, moved: moves.length, moves, protectedSlotsUnchanged,
            reason: 'Sorting stopped because the final inventory order or protected-slot invariant could not be verified.' };
    }
    const consolidation = await consolidateInventoryStacks(bot);
    return {
        ok: consolidation.ok !== false,
        verified: consolidation.ok !== false,
        moved: moves.length,
        moves,
        consolidation,
        protectedSlotsUnchanged,
        reason: consolidation.ok === false
            ? consolidation.reason
            : 'Ordinary main-inventory stacks were sorted. Compatible stacks were consolidated when the client API supports it; protected stacks, gear, and hotbar were left untouched.'
    };
}

module.exports = { planInventoryOrganization, moveCommonFoodToHotbar, isExplicitFoodOrganizationRequest, planInventorySorting, sortInventorySafely, consolidateInventoryStacks };
