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

module.exports = { planInventoryOrganization };
