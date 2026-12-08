'use strict';

const MAX_BUILD_PLACEMENTS = 512;
const MAX_PLACE_DISTANCE = 4.5;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function positionKey(position) {
    return [position.x, position.y, position.z].join(',');
}

function resolveBuildPosition(origin, placement, VectorClass) {
    return new VectorClass(
        Math.floor(origin.x) + placement.x,
        Math.floor(origin.y) + placement.y,
        Math.floor(origin.z) + placement.z
    );
}

function getRegistry(bot) {
    return bot?.registry || bot?.mcData || bot?.minecraftData || {};
}

function getItemStack(bot, name) {
    const slots = bot?.inventory?.slots;
    if (!Array.isArray(slots)) return null;
    for (let slot = 5; slot < slots.length; slot++) {
        const item = slots[slot];
        if (item?.name === name && Number(item.count) > 0) return { ...item, slot };
    }
    return null;
}

function isAir(block) {
    return Boolean(block && (block.name === 'air' || block.name === 'cave_air' || block.name === 'void_air'));
}

function getSupport(bot, targetPosition, plannedPositions) {
    const directions = [
        { offset: new targetPosition.constructor(0, -1, 0), face: new targetPosition.constructor(0, 1, 0) },
        { offset: new targetPosition.constructor(0, 0, -1), face: new targetPosition.constructor(0, 0, 1) },
        { offset: new targetPosition.constructor(0, 0, 1), face: new targetPosition.constructor(0, 0, -1) },
        { offset: new targetPosition.constructor(-1, 0, 0), face: new targetPosition.constructor(1, 0, 0) },
        { offset: new targetPosition.constructor(1, 0, 0), face: new targetPosition.constructor(-1, 0, 0) },
        { offset: new targetPosition.constructor(0, 1, 0), face: new targetPosition.constructor(0, -1, 0) }
    ];
    for (const direction of directions) {
        const position = targetPosition.plus(direction.offset);
        const block = bot.blockAt(position);
        if (block && !isAir(block) && block.boundingBox === 'block') {
            return { block, face: direction.face, position };
        }
        if (plannedPositions.has(positionKey(position))) {
            // A previously placed blueprint block may become a support after verification.
            continue;
        }
    }
    return null;
}

function validateBuildEnvironment(bot, blueprint, origin) {
    if (!bot?.entity || !bot?.inventory?.slots || typeof bot.blockAt !== 'function' ||
        typeof bot.placeBlock !== 'function' || typeof bot.equip !== 'function') {
        return { ok: false, reason: 'Required placement, inventory, or world APIs are unavailable.' };
    }
    if (!origin || ![origin.x, origin.y, origin.z].every(Number.isFinite)) {
        return { ok: false, reason: 'A finite build origin is required.' };
    }
    if (!blueprint || !Array.isArray(blueprint.blocks) || blueprint.blocks.length < 1 ||
        blueprint.blocks.length > MAX_BUILD_PLACEMENTS) {
        return { ok: false, reason: 'Approved build batches are limited to 1–512 blocks.' };
    }

    const registry = getRegistry(bot);
    const placements = [];
    const VectorClass = bot.entity.position.constructor;
    if (typeof VectorClass !== 'function') return { ok: false, reason: 'Bot position vector type is unavailable.' };
    const required = new Map();
    const occupied = new Set();
    for (const entry of blueprint.blocks) {
        const name = String(entry?.name || '').toLowerCase();
        const definition = registry.blocksByName?.[name];
        const itemDefinition = registry.itemsByName?.[name];
        if (!definition || !itemDefinition) return { ok: false, reason: 'Missing matching block/item registry entry for ' + name + '.' };
        if (!Number.isInteger(entry.x) || !Number.isInteger(entry.y) || !Number.isInteger(entry.z) ||
            entry.x < 0 || entry.y < 0 || entry.z < 0 || entry.x > 31 || entry.y > 31 || entry.z > 31) {
            return { ok: false, reason: 'Blueprint coordinates are invalid.' };
        }
        const position = resolveBuildPosition(origin, entry, VectorClass);
        const key = positionKey(position);
        if (occupied.has(key)) return { ok: false, reason: 'Blueprint contains duplicate target coordinates.' };
        occupied.add(key);
        const existing = bot.blockAt(position);
        if (!existing) return { ok: false, reason: 'Target block state is unavailable at ' + key + '; refusing placement.' };
        if (!isAir(existing)) {
            return { ok: false, reason: 'Refusing to overwrite existing ' + existing.name + ' at ' + key + '.' };
        }
        const distance = bot.entity.position.distanceTo(position.offset(0.5, 0.5, 0.5));
        if (!Number.isFinite(distance) || distance > MAX_PLACE_DISTANCE) {
            return { ok: false, reason: 'Target ' + key + ' is outside the 4.5-block placement range.' };
        }
        required.set(name, (required.get(name) || 0) + 1);
        placements.push({ name, position, blockId: definition.id, itemId: itemDefinition.id });
    }

    for (const [name, count] of required) {
        const available = bot.inventory.slots.slice(5).reduce((sum, item) =>
            sum + (item?.name === name ? Number(item.count) || 0 : 0), 0);
        if (available < count) return { ok: false, reason: 'Not enough ' + name + ': need ' + count + ', have ' + available + '.' };
    }

    return { ok: true, placements, required };
}

async function placeBlueprintBatch(bot, blueprint, origin) {
    const checked = validateBuildEnvironment(bot, blueprint, origin);
    if (!checked.ok) return { ok: false, verified: false, placed: 0, reason: checked.reason };

    const plannedPositions = new Set(checked.placements.map(entry => positionKey(entry.position)));
    const completed = [];
    for (const placement of checked.placements) {
        // Re-check target immediately before acting; never replace a block that appeared after preflight.
        const currentTarget = bot.blockAt(placement.position);
        if (!currentTarget || !isAir(currentTarget)) {
            return { ok: false, verified: false, placed: completed.length, completed, reason: 'Target state is unavailable or changed during execution; stopped without overwriting it.' };
        }
        const support = getSupport(bot, placement.position, plannedPositions);
        if (!support) {
            return { ok: false, verified: false, placed: completed.length, completed, reason: 'No solid adjacent support face for ' + positionKey(placement.position) + '.' };
        }
        const item = getItemStack(bot, placement.name);
        if (!item) {
            return { ok: false, verified: false, placed: completed.length, completed, reason: 'Required block stack disappeared during execution.' };
        }
        try {
            await bot.equip(item, 'hand');
            await bot.placeBlock(support.block, support.face);
        } catch (error) {
            return { ok: false, verified: false, placed: completed.length, completed, reason: 'Block placement failed: ' + error.message };
        }
        await sleep(250);
        const actual = bot.blockAt(placement.position);
        if (!actual || actual.name !== placement.name) {
            return { ok: false, verified: false, placed: completed.length, completed, reason: 'Placement postcondition failed at ' + positionKey(placement.position) + '.' };
        }
        completed.push({ name: placement.name, position: positionKey(placement.position) });
    }

    return {
        ok: true,
        verified: completed.length === checked.placements.length,
        placed: completed.length,
        completed,
        reason: 'Every block placement was individually verified.'
    };
}

module.exports = {
    MAX_BUILD_PLACEMENTS,
    MAX_PLACE_DISTANCE,
    validateBuildEnvironment,
    placeBlueprintBatch
};
