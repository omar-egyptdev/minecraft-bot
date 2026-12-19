'use strict';

const { isWalkable } = require('../help/navigation');

const TREE_LOGS = Object.freeze([
    'oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log',
    'dark_oak_log', 'mangrove_log', 'cherry_log'
]);

const FOOD_CROPS = Object.freeze({
    carrots: 7,
    potatoes: 7,
    beetroots: 3
});

const DIRECTIONS = Object.freeze([[1, 0], [-1, 0], [0, 1], [0, -1]]);

const MINING_BLOCKS = Object.freeze([
    'stone', 'coal_ore', 'deepslate_coal_ore',
    'iron_ore', 'deepslate_iron_ore',
    'copper_ore', 'deepslate_copper_ore',
    'gold_ore', 'deepslate_gold_ore',
    'redstone_ore', 'deepslate_redstone_ore',
    'lapis_ore', 'deepslate_lapis_ore',
    'diamond_ore', 'deepslate_diamond_ore',
    'emerald_ore', 'deepslate_emerald_ore'
]);
const ORE_TOOL_RANK = Object.freeze({
    coal_ore: 0.5, deepslate_coal_ore: 0.5, stone: 0.5,
    iron_ore: 1, deepslate_iron_ore: 1, copper_ore: 1, deepslate_copper_ore: 1,
    gold_ore: 1, deepslate_gold_ore: 1, redstone_ore: 1, deepslate_redstone_ore: 1,
    lapis_ore: 1, deepslate_lapis_ore: 1,
    diamond_ore: 2, deepslate_diamond_ore: 2,
    emerald_ore: 2, deepslate_emerald_ore: 2
});
function hasNearbyMob(bot, position, radius = 8) {
    const entities = Object.values(bot?.entities || {});
    return entities.some(entity => entity && entity !== bot.entity && entity.type === 'mob' &&
        entity.position && distance(entity.position, position) <= radius);
}
function exposedMiningBlock(bot, position) {
    const sides = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    let exposed = false;
    for (const [dx,dy,dz] of sides) {
        const adjacent = blockAt(bot, { x: position.x + dx, y: position.y + dy, z: position.z + dz });
        if (!adjacent) continue;
        if (['lava', 'flowing_lava', 'water', 'flowing_water'].includes(adjacent.name)) return false;
        if (adjacent.name === 'air' || adjacent.name === 'cave_air') exposed = true;
    }
    return exposed && !hasNearbyMob(bot, position, 8);
}
function scanMiningResources(bot, options = {}) {
    if (!bot?.entity?.position || typeof bot.findBlocks !== 'function') return [];
    const radius = Number.isFinite(options.maxDistance) ? Math.max(4, Math.min(16, options.maxDistance)) : 10;
    const maxTargets = Number.isInteger(options.maxTargets) ? Math.max(1, Math.min(8, options.maxTargets)) : 5;
    const groups = [
        ['stone'],
        ['coal_ore', 'deepslate_coal_ore'],
        ['iron_ore', 'deepslate_iron_ore'],
        ['diamond_ore', 'deepslate_diamond_ore'],
        ['copper_ore', 'deepslate_copper_ore', 'gold_ore', 'deepslate_gold_ore', 'redstone_ore', 'deepslate_redstone_ore', 'lapis_ore', 'deepslate_lapis_ore', 'emerald_ore', 'deepslate_emerald_ore']
    ];
    const perGroup = Math.max(1, Math.min(2, Math.floor(maxTargets / groups.length)));
    const result = [];
    for (const names of groups) {
        let added = 0;
        for (const position of findPositions(bot, names, radius, perGroup * 3)) {
            const block = blockAt(bot, position);
            if (!block || !names.includes(block.name) || block.diggable === false) continue;
            if (!exposedMiningBlock(bot, position)) continue;
            const standPositions = safeStandPositions(bot, position);
            if (!standPositions.length) continue;
            result.push({
                kind: 'mining', block: block.name,
                position: { x: position.x, y: position.y, z: position.z },
                distance: Math.round(distance(bot.entity.position, position) * 10) / 10,
                requiredPickaxeRank: ORE_TOOL_RANK[block.name] || 1,
                standPositions
            });
            added++;
            if (added >= perGroup) break;
        }
    }
    return result.sort((a,b) => a.distance - b.distance);
}
function scanMiningResources(bot, options = {}) {
    if (!bot?.entity?.position || typeof bot.findBlocks !== 'function') return [];
    const radius = Number.isFinite(options.maxDistance) ? Math.max(4, Math.min(16, options.maxDistance)) : 10;
    const maxTargets = Number.isInteger(options.maxTargets) ? Math.max(1, Math.min(8, options.maxTargets)) : 5;
    const result = [];
    for (const position of findPositions(bot, MINING_BLOCKS, radius, maxTargets * 5)) {
        const block = blockAt(bot, position);
        if (!block || !MINING_BLOCKS.includes(block.name) || block.diggable === false) continue;
        if (!exposedMiningBlock(bot, position)) continue; // Never dig blind tunnels or downwards.
        const standPositions = safeStandPositions(bot, position);
        if (!standPositions.length) continue;
        result.push({
            kind: 'mining', block: block.name,
            position: { x: position.x, y: position.y, z: position.z },
            distance: Math.round(distance(bot.entity.position, position) * 10) / 10,
            requiredPickaxeRank: ORE_TOOL_RANK[block.name] || 1,
            standPositions
        });
        if (result.length >= maxTargets) break;
    }
    return result.sort((a,b) => a.distance - b.distance);
}


function distance(a, b) {
    if (!a || !b) return Infinity;
    const dx = Number(a.x) - Number(b.x);
    const dy = Number(a.y) - Number(b.y);
    const dz = Number(a.z) - Number(b.z);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function blockAt(bot, position) {
    try {
        const Vector = bot.entity.position.constructor;
        return bot.blockAt(new Vector(position.x, position.y, position.z));
    } catch {
        return null;
    }
}

function hasNearbyMatchingLeaves(bot, position, logName) {
    const species = logName.replace(/_log$/, '');
    for (let dx = -3; dx <= 3; dx++) {
        for (let dy = -2; dy <= 3; dy++) {
            for (let dz = -3; dz <= 3; dz++) {
                if (dx === 0 && dy === 0 && dz === 0) continue;
                const block = blockAt(bot, {
                    x: position.x + dx,
                    y: position.y + dy,
                    z: position.z + dz
                });
                if (!block || !String(block.name || '').endsWith('_leaves')) continue;
                if (block.name.startsWith(species + '_')) return true;
            }
        }
    }
    return false;
}

function safeStandPositions(bot, targetPosition) {
    return DIRECTIONS.map(([dx, dz]) => ({
        x: Math.floor(targetPosition.x) + dx,
        y: Math.floor(targetPosition.y),
        z: Math.floor(targetPosition.z) + dz
    })).filter(position => {
        try {
            return isWalkable(bot, position.x, position.y, position.z);
        } catch {
            return false;
        }
    });
}

function findPositions(bot, names, maxDistance, count) {
    const registry = bot?.registry?.blocksByName || bot?.mcData?.blocksByName || {};
    const ids = names.map(name => registry[name]?.id).filter(Number.isInteger);
    if (!ids.length || typeof bot?.findBlocks !== 'function') return [];
    try {
        return bot.findBlocks({ matching: ids, maxDistance, count }) || [];
    } catch {
        return [];
    }
}

function scanAdventureResources(bot, options = {}) {
    if (!bot?.entity?.position || typeof bot.blockAt !== 'function' || typeof bot.findBlocks !== 'function') {
        return { available: false, wood: [], food: [], reason: 'World scanning APIs are unavailable.' };
    }

    const maxDistance = Number.isFinite(options.maxDistance)
        ? Math.max(4, Math.min(24, options.maxDistance))
        : 12;
    const maxTargets = Number.isInteger(options.maxTargets)
        ? Math.max(1, Math.min(12, options.maxTargets))
        : 6;
    const origin = bot.entity.position;

    const wood = [];
    for (const position of findPositions(bot, TREE_LOGS, maxDistance, maxTargets * 3)) {
        const block = blockAt(bot, position);
        if (!block || !TREE_LOGS.includes(block.name) || block.diggable === false) continue;
        if (!hasNearbyMatchingLeaves(bot, position, block.name)) continue;
        const standPositions = safeStandPositions(bot, position);
        if (!standPositions.length) continue;
        wood.push({
            kind: 'wood',
            block: block.name,
            position: { x: position.x, y: position.y, z: position.z },
            distance: Math.round(distance(origin, position) * 10) / 10,
            standPositions
        });
        if (wood.length >= maxTargets) break;
    }

    const food = [];
    for (const position of findPositions(bot, Object.keys(FOOD_CROPS), maxDistance, maxTargets * 3)) {
        const block = blockAt(bot, position);
        if (!block || !Object.hasOwn(FOOD_CROPS, block.name) || block.diggable === false) continue;
        let properties = {};
        try {
            properties = typeof block.getProperties === 'function' ? block.getProperties() : {};
        } catch {}
        const age = Number(properties.age ?? block.metadata);
        if (!Number.isFinite(age) || age < FOOD_CROPS[block.name]) continue;
        const standPositions = safeStandPositions(bot, position);
        if (!standPositions.length) continue;
        food.push({
            kind: 'food',
            block: block.name,
            position: { x: position.x, y: position.y, z: position.z },
            distance: Math.round(distance(origin, position) * 10) / 10,
            age,
            matureAge: FOOD_CROPS[block.name],
            standPositions
        });
        if (food.length >= maxTargets) break;
    }

    const mining = scanMiningResources(bot, { maxDistance, maxTargets });
    const byDistance = (a, b) => a.distance - b.distance;
    wood.sort(byDistance);
    food.sort(byDistance);
    return {
        available: true,
        scanRadius: maxDistance,
        wood,
        food,
        mining,
        counts: { wood: wood.length, food: food.length, mining: mining.length },
        note: 'Discovery only: no blocks are mined or harvested by this scanner.'
    };
}

module.exports = { TREE_LOGS, FOOD_CROPS, MINING_BLOCKS, ORE_TOOL_RANK, hasNearbyMob, exposedMiningBlock, scanMiningResources, scanAdventureResources };
