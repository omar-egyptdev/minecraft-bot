'use strict';

// Entity-name policy is intentionally explicit: unknown entities are never
// treated as hostile or as food. This prevents accidental attacks on pets,
// villagers, players, or newly introduced mob types.
const HOSTILE_MOBS = new Set([
    'blaze', 'bogged', 'breeze', 'cave_spider', 'creeper', 'drowned', 'elder_guardian',
    'endermite', 'evoker', 'ghast', 'guardian', 'hoglin', 'husk', 'magma_cube',
    'phantom', 'piglin_brute', 'pillager', 'ravager', 'shulker', 'silverfish',
    'skeleton', 'slime', 'spider', 'stray', 'vex', 'vindicator', 'warden', 'wither', 'ender_dragon', 'witch',
    'wither_skeleton', 'zoglin', 'zombie', 'zombie_villager'
]);
const FOOD_ANIMALS = new Set(['cow', 'pig', 'sheep', 'chicken', 'rabbit']);
const EXPLOSIVE_MOBS = new Set(['creeper']);

function normalizedName(entity) {
    return typeof entity?.name === 'string' ? entity.name.trim().toLowerCase().replace(/\s+/g, '_') : '';
}

function distanceBetween(a, b) {
    if (!a || !b || ![a.x, a.y, a.z, b.x, b.y, b.z].every(Number.isFinite)) return Infinity;
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function hasUsableFood(slots) {
    if (!Array.isArray(slots)) return false;
    return slots.some(item => item && Number(item.count) > 0 && (
        /^(?:cooked_|baked_)/.test(item.name || '') ||
        ['steak', 'bread', 'golden_carrot', 'golden_apple', 'carrot', 'apple',
            'melon', 'pumpkin_pie', 'raw_beef', 'raw_porkchop', 'raw_chicken', 'raw_mutton', 'raw_rabbit', 'raw_cod', 'raw_salmon', 'cookie', 'beetroot', 'potato', 'beetroot_soup'].includes(item.name)
    ));
}

function selectMobTarget(entities, botPosition, options = {}) {
    if (!Array.isArray(entities) || !botPosition) return null;
    const defenseRange = Number.isFinite(options.defenseRange) ? options.defenseRange : 7;
    const huntRange = Number.isFinite(options.huntRange) ? options.huntRange : 12;
    const minimumCombatHealth = Number.isFinite(options.minimumCombatHealth) ? options.minimumCombatHealth : 9;

    const visible = entities
        .filter(entity => entity && entity.type !== 'player' && entity.position &&
            [entity.position.x, entity.position.y, entity.position.z].every(Number.isFinite))
        .map(entity => ({ entity, name: normalizedName(entity), distance: distanceBetween(botPosition, entity.position) }))
        .filter(entry => Number.isFinite(entry.distance));

    const threats = visible
        .filter(entry => HOSTILE_MOBS.has(entry.name) && entry.distance <= defenseRange)
        .sort((a, b) => a.distance - b.distance);
    const threat = threats[0];
    if (threat) {
        if (options.health < minimumCombatHealth) {
            return { kind: 'retreat', entity: threat.entity, distance: threat.distance, reason: 'health too low to engage' };
        }
        return {
            kind: 'defense',
            entity: threat.entity,
            distance: threat.distance,
            explosive: EXPLOSIVE_MOBS.has(threat.name)
        };
    }

    if (!options.allowHunting || !options.canHunt || options.hasQueuedOwnerWork ||
        !Number.isFinite(options.food) || options.food > (Number.isFinite(options.huntFoodThreshold) ? options.huntFoodThreshold : 12) || options.health < minimumCombatHealth) return null;

    const prey = visible
        .filter(entry => FOOD_ANIMALS.has(entry.name) && entry.distance <= huntRange)
        .sort((a, b) => a.distance - b.distance);
    if (!prey.length) return null;
    return { kind: 'hunt', entity: prey[0].entity, distance: prey[0].distance };
}

module.exports = { HOSTILE_MOBS, FOOD_ANIMALS, hasUsableFood, selectMobTarget };
