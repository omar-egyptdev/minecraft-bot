'use strict';

const BLOCK_GROUPS = Object.freeze({
    workstations: ['crafting_table', 'furnace', 'blast_furnace', 'smoker'],
    storage: ['chest', 'trapped_chest', 'barrel'],
    ores: [
        'coal_ore', 'iron_ore', 'gold_ore', 'redstone_ore', 'lapis_ore',
        'diamond_ore', 'emerald_ore', 'copper_ore', 'deepslate_iron_ore',
        'deepslate_gold_ore', 'deepslate_diamond_ore'
    ],
    hazards: ['lava', 'fire', 'cactus', 'magma_block']
});

function round(value) {
    return Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
}

function distanceBetween(a, b) {
    if (!a || !b) return Infinity;
    if (typeof a.distanceTo === 'function') return a.distanceTo(b);
    const dx = Number(a.x) - Number(b.x);
    const dy = Number(a.y) - Number(b.y);
    const dz = Number(a.z) - Number(b.z);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function nearbyEntities(bot, maxDistance = 24, limit = 12) {
    if (!bot?.entity?.position) return [];
    const self = bot.entity;
    return Object.values(bot.entities || {})
        .filter(entity => entity && entity !== self && entity.position &&
            (entity.type === 'player' || entity.type === 'mob' || entity.username || entity.name))
        .map(entity => ({
            name: entity.username || entity.name || 'unknown',
            kind: entity.type === 'player' || entity.username ? 'player' : (entity.type || 'entity'),
            distance: round(distanceBetween(self.position, entity.position)),
            position: {
                x: round(entity.position.x),
                y: round(entity.position.y),
                z: round(entity.position.z)
            }
        }))
        .filter(entity => entity.distance !== null && entity.distance <= maxDistance)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, limit);
}

function nearbyBlockGroups(bot, options = {}) {
    const maxDistance = Number.isFinite(options.maxDistance)
        ? Math.max(4, Math.min(32, options.maxDistance))
        : 16;
    const count = Number.isInteger(options.countPerGroup)
        ? Math.max(1, Math.min(5, options.countPerGroup))
        : 3;
    const registry = bot?.registry?.blocksByName || bot?.mcData?.blocksByName || {};
    const groups = {};

    if (typeof bot?.findBlocks !== 'function') return groups;

    for (const [groupName, names] of Object.entries(BLOCK_GROUPS)) {
        const ids = names.map(name => registry[name]?.id).filter(Number.isInteger);
        if (!ids.length) {
            groups[groupName] = [];
            continue;
        }

        try {
            const positions = bot.findBlocks({ matching: ids, maxDistance, count }) || [];
            groups[groupName] = positions.slice(0, count).map(position => {
                const block = typeof bot.blockAt === 'function' ? bot.blockAt(position) : null;
                return {
                    name: block?.name || 'unknown',
                    distance: bot.entity?.position ? round(distanceBetween(bot.entity.position, position)) : null,
                    position: {
                        x: round(position.x),
                        y: round(position.y),
                        z: round(position.z)
                    }
                };
            });
        } catch {
            groups[groupName] = [];
        }
    }
    return groups;
}

function createWorldSnapshot(bot, options = {}) {
    if (!bot?.entity?.position) {
        return { available: false, reason: 'World observations require a spawned bot.' };
    }
    const maxDistance = Number.isFinite(options.maxDistance)
        ? Math.max(4, Math.min(32, options.maxDistance))
        : 16;
    const position = bot.entity.position;
    return {
        available: true,
        scanRadius: maxDistance,
        position: { x: round(position.x), y: round(position.y), z: round(position.z) },
        nearbyEntities: nearbyEntities(bot, Math.max(maxDistance, 24), 12),
        nearbyBlocks: nearbyBlockGroups(bot, { maxDistance, countPerGroup: options.countPerGroup }),
        note: 'Bounded nearby scan only; this is not a full world map.'
    };
}

module.exports = { BLOCK_GROUPS, createWorldSnapshot, nearbyEntities, nearbyBlockGroups, distanceBetween };
