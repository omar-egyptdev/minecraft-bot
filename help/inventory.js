'use strict';

const COMMON_FOOD = new Set([
    'apple', 'baked_potato', 'beetroot', 'bread', 'carrot', 'potato', 'cooked_beef',
    'cooked_chicken', 'cooked_fish', 'cooked_mutton', 'cooked_porkchop',
    'cooked_rabbit', 'cookie', 'melon', 'mushroom_stew', 'pumpkin_pie',
    'rabbit_stew', 'raw_beef', 'raw_chicken', 'raw_fish', 'raw_mutton',
    'raw_porkchop', 'raw_rabbit', 'sweet_berries', 'fish', 'cooked_cod',
    'cooked_salmon', 'raw_cod', 'raw_salmon'
]);

const FOOD_ITEMS = new Set([...COMMON_FOOD, 'golden_apple', 'enchanted_golden_apple']);

const PROTECTED_ITEMS = new Set([
    'diamond', 'diamond_block', 'diamond_ore', 'emerald', 'emerald_block',
    'emerald_ore', 'enchanted_golden_apple', 'elytra', 'golden_apple',
    'nether_star', 'netherite_ingot', 'netherite_block', 'netherite_scrap',
    'totem_of_undying', 'beacon'
]);

const MATERIAL_RANK = Object.freeze({
    netherite: 7,
    diamond: 6,
    iron: 5,
    chainmail: 4,
    gold: 3,
    golden: 3,
    stone: 2,
    leather: 1,
    wood: 0,
    wooden: 0
});

const ARMOR_ROLES = Object.freeze({
    helmet: 'head',
    turtle_helmet: 'head',
    chestplate: 'torso',
    leggings: 'legs',
    boots: 'feet'
});

const EQUIPMENT_ROLES = Object.freeze([
    'head', 'torso', 'legs', 'feet', 'sword', 'pickaxe', 'axe', 'shovel', 'hoe', 'bow', 'shield'
]);

function normalizeItemName(item) {
    return String(item && item.name ? item.name : '').trim().toLowerCase();
}

function classifyItem(item) {
    const name = normalizeItemName(item);
    if (!name) return { name: '', category: 'unknown', isCommonFood: false, isProtected: false };

    let category = 'other';
    if (FOOD_ITEMS.has(name)) category = 'food';
    else if (/(?:helmet|chestplate|leggings|boots)$/.test(name)) category = 'armor';
    else if (/(?:sword|pickaxe|axe|shovel|hoe)$/.test(name)) category = 'tool';
    else if (/(?:potion|splash_potion|lingering_potion)$/.test(name)) category = 'potion';
    else if (/(?:bow|crossbow|shield|trident)$/.test(name)) category = 'weapon';
    else if (name === 'ender_pearl' || name === 'snowball' || name === 'egg') category = 'projectile';
    else if ((item.blockId !== undefined && item.blockId !== null && item.blockId >= 0) ||
        /(?:_block|_planks|_log|_ore|_stone|_wool|_glass|_bricks)$/.test(name)) category = 'block';

    return {
        name,
        category,
        isCommonFood: COMMON_FOOD.has(name),
        isProtected: PROTECTED_ITEMS.has(name) || /^(?:diamond|emerald|netherite)_/.test(name)
    };
}

function getItemMaterialRank(name) {
    const material = Object.keys(MATERIAL_RANK).find(key => name.startsWith(key + '_'));
    return material ? MATERIAL_RANK[material] : -1;
}

function equipmentRole(item) {
    const name = normalizeItemName(item);
    if (!name) return null;
    if (name.endsWith('_turtle_helmet') || name === 'turtle_helmet') return 'head';
    for (const [suffix, role] of Object.entries(ARMOR_ROLES)) {
        if (name.endsWith('_' + suffix) || name === suffix) return role;
    }
    for (const role of ['sword', 'pickaxe', 'axe', 'shovel', 'hoe', 'bow', 'shield']) {
        if (name.endsWith('_' + role) || name === role) return role;
    }
    return null;
}

function recommendEquipment(items) {
    const recommendations = {};
    for (const role of EQUIPMENT_ROLES) {
        recommendations[role] = null;
        const candidates = (Array.isArray(items) ? items : [])
            .filter(item => equipmentRole(item) === role)
            .map(item => ({
                item,
                score: Math.max(0, getItemMaterialRank(normalizeItemName(item))) * 100,
                name: normalizeItemName(item)
            }))
            .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
        if (candidates.length) {
            const best = candidates[0];
            recommendations[role] = {
                name: best.name,
                count: Number.isFinite(best.item.count) ? best.item.count : 1,
                slot: Number.isInteger(best.item.slot) ? best.item.slot : null,
                score: best.score
            };
        } else {
            recommendations[role] = null;
        }
    }
    return recommendations;
}

function createInventorySnapshot(bot) {
    const slots = bot && bot.inventory && Array.isArray(bot.inventory.slots)
        ? bot.inventory.slots
        : null;
    if (!slots) {
        return { available: false, itemStacks: 0, totalItems: 0, emptySlots: null, inventorySlots: 0, items: [], categories: {}, recommendations: null };
    }

    const items = [];
    const categories = {};
    let totalItems = 0;

    // Player inventory slots 0-4 are the crafting output/grid. Include armor,
    // main inventory, hotbar, and any version-specific extra slots from slot 5 onward.
    for (let slot = 5; slot < slots.length; slot++) {
        const item = slots[slot];
        if (!item) continue;
        const classification = classifyItem(item);
        const count = Number.isFinite(item.count) ? item.count : 1;
        totalItems += count;
        categories[classification.category] = (categories[classification.category] || 0) + count;
        items.push({
            slot,
            name: classification.name,
            displayName: typeof item.displayName === 'string' ? item.displayName : classification.name,
            count,
            category: classification.category,
            isCommonFood: classification.isCommonFood,
            protected: classification.isProtected,
            ...(Number.isInteger(item.type) ? { type: item.type } : {}),
            ...(Number.isInteger(item.metadata) ? { metadata: item.metadata } : {}),
            ...(classification.category === 'potion' ? {
                potionData: {
                    nbt: item.nbt || null,
                    components: item.components || null
                }
            } : {})
        });
    }

    return {
        available: true,
        itemStacks: items.length,
        totalItems,
        emptySlots: slots.slice(5).filter(item => !item).length,
        inventorySlots: slots.length - 5,
        items,
        categories,
        recommendations: recommendEquipment(items)
    };
}

module.exports = {
    COMMON_FOOD,
    PROTECTED_ITEMS,
    classifyItem,
    createInventorySnapshot,
    recommendEquipment
};
