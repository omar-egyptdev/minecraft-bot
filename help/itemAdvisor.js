'use strict';

const { classifyItem, COMMON_FOOD, PROTECTED_ITEMS, recommendEquipment } = require('./inventory');

const BLOCK_ITEMS = new Set(['stone', 'dirt', 'grass_block', 'cobblestone', 'deepslate', 'netherrack', 'end_stone', 'sand', 'red_sand', 'gravel', 'glass', 'obsidian', 'clay', 'bricks', 'bookshelf', 'oak_planks', 'spruce_planks', 'birch_planks', 'jungle_planks', 'acacia_planks', 'dark_oak_planks']);

const RARE_FOOD = new Set(['golden_apple', 'enchanted_golden_apple']);
const DANGEROUS_ITEM_NAMES = new Set([
    'tnt', 'flint_and_steel', 'fire_charge', 'lava_bucket', 'water_bucket',
    'end_crystal', 'respawn_anchor'
]);

function findInventoryItem(items, requestedName) {
    const normalized = String(requestedName || '').trim().toLowerCase().replace(/^minecraft:/, '');
    if (!normalized) return null;
    return (Array.isArray(items) ? items : []).find(item =>
        String(item.name || '').toLowerCase().replace(/^minecraft:/, '') === normalized
    ) || null;
}

function assessItemUse(requestedName, inventorySnapshot, context = {}) {
    const snapshot = inventorySnapshot || {};
    if (snapshot.available !== true || !Array.isArray(snapshot.items)) {
        return { ok: false, available: false, reason: 'Inventory snapshot is unavailable.' };
    }

    const item = findInventoryItem(snapshot.items, requestedName);
    if (!item) {
        return { ok: false, available: true, reason: 'That exact item is not in the accessible inventory.' };
    }

    const name = item.name.toLowerCase();
    const classification = classifyItem(item);
    const base = {
        ok: true,
        available: true,
        item: { name, count: item.count, slot: item.slot, category: classification.category },
        actionsTaken: false
    };

    if (DANGEROUS_ITEM_NAMES.has(name)) {
        return {
            ...base,
            recommendation: 'do_not_use_in_help_mode',
            requiresApproval: true,
            reason: 'This item can cause environmental damage or irreversible world changes. Help Mode will not activate it.'
        };
    }

    if (RARE_FOOD.has(name) || PROTECTED_ITEMS.has(name)) {
        return {
            ...base,
            recommendation: 'owner_approval_required',
            requiresApproval: true,
            reason: 'This is a protected or rare item; it must never be consumed or activated automatically.'
        };
    }

    if (COMMON_FOOD.has(name)) {
        const inHotbar = Number.isInteger(item.slot) && item.slot >= 36 && item.slot <= 44;
        return {
            ...base,
            recommendation: 'eat_only_when_hungry',
            requiresApproval: false,
            autoUseEligible: context.autoEatCommonFood === true && inHotbar,
            reason: inHotbar
                ? 'Ordinary food can be used by the configured survival routine when hunger reaches its threshold.'
                : 'Ordinary food is safe for the survival routine, but it is not in the hotbar and will not be moved automatically.'
        };
    }

    if (classification.category === 'weapon' || name.endsWith('_sword') || name === 'sword') {
        return {
            ...base,
            recommendation: 'disabled_in_help_mode',
            requiresApproval: true,
            reason: 'Combat weapon use belongs to Fight Mode, not Help Mode.'
        };
    }

    if (classification.category === 'projectile' || classification.category === 'weapon' || /_sword$/.test(name)) {
        return {
            ...base,
            recommendation: 'disabled_in_help_mode',
            requiresApproval: true,
            reason: 'Combat and projectile use belong to Fight Mode, not Help Mode.'
        };
    }

    const role = recommendEquipment([item]);
    const equipRole = Object.keys(role).find(key => role[key] !== null);
    if (equipRole) {
        return {
            ...base,
            recommendation: 'equip_on_owner_request',
            equipRole,
            requiresApproval: true,
            reason: 'Equipment changes require an explicit owner request and a post-equip verification.'
        };
    }

    if (classification.category === 'potion') {
        return {
            ...base,
            recommendation: 'inspect_effect_before_use',
            requiresApproval: true,
            reason: 'Potion effects cannot be safely inferred from the item name alone. Help Mode will not drink or throw an unidentified potion.'
        };
    }

    if (classification.category === 'block' || BLOCK_ITEMS.has(name)) {
        return {
            ...base,
            recommendation: 'place_only_in_approved_build',
            requiresApproval: true,
            reason: 'Block placement changes the world and is only allowed through a validated, owner-approved build plan.'
        };
    }

    if (classification.category === 'projectile' || classification.category === 'weapon') {
        return {
            ...base,
            recommendation: 'disabled_in_help_mode',
            requiresApproval: true,
            reason: 'Combat and projectile use belong to Fight Mode, not Help Mode.'
        };
    }

    return {
        ...base,
        recommendation: 'manual_review',
        requiresApproval: true,
        reason: 'No safe item-specific handler exists for this item yet; nothing was activated.'
    };
}

module.exports = { RARE_FOOD, DANGEROUS_ITEM_NAMES, BLOCK_ITEMS, findInventoryItem, assessItemUse };
