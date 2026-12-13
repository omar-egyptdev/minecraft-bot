'use strict';

const { isWalkable } = require('../help/navigation');

const TREE_LOGS = Object.freeze([
    'oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log',
    'dark_oak_log', 'mangrove_log', 'cherry_log'
]);

const FOOD_CROPS = Object.freeze({
    wheat: 7,
    carrots: 7,
    potatoes: 7,
    beetroots: 3
});

const DIRECTIONS = Object.freeze([[1, 0], [-1, 0], [0, 1], [0, -1]]);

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

    const byDistance = (a, b) => a.distance - b.distance;
    wood.sort(byDistance);
    food.sort(byDistance);
    return {
        available: true,
        scanRadius: maxDistance,
        wood,
        food,
        counts: { wood: wood.length, food: food.length },
        note: 'Discovery only: no blocks are mined or harvested by this scanner.'
    };
}

module.exports = { TREE_LOGS, FOOD_CROPS, scanAdventureResources };
