'use strict';

const MAX_PATH_NODES = 600;
const MAX_PATH_DISTANCE = 20;
const HAZARDS = /(?:lava|water|fire|cactus|magma|campfire|powder_snow|sweet_berry_bush|cobweb|wither_rose|pointed_dripstone)/;

function keyOf(x, y, z) {
    return x + ',' + y + ',' + z;
}

function isPassable(block) {
    // Mineflayer marks non-solid plants (grass, ferns, flowers, etc.) as
    // boundingBox='empty'. They do not occupy the player's collision space.
    // Keep hazards blocked even when their collision box is empty (e.g. water).
    return Boolean(block && !HAZARDS.test(block.name || '') &&
        (block.boundingBox === 'empty' ||
            block.name === 'air' || block.name === 'cave_air' || block.name === 'void_air'));
}

function isSafeFloor(block) {
    return Boolean(block && block.boundingBox === 'block' && !HAZARDS.test(block.name || ''));
}

function isWalkable(bot, x, y, z) {
    if (typeof bot?.blockAt !== 'function') return false;
    const VectorClass = bot.entity.position.constructor;
    if (typeof VectorClass !== 'function') return false;
    const feet = bot.blockAt(new VectorClass(x, y, z));
    const head = bot.blockAt(new VectorClass(x, y + 1, z));
    const floor = bot.blockAt(new VectorClass(x, y - 1, z));
    return isPassable(feet) && isPassable(head) && isSafeFloor(floor);
}

function findSafePath(bot, targetPosition, options = {}) {
    const startPosition = bot?.entity?.position;
    if (!startPosition || !targetPosition || typeof bot.blockAt !== 'function') {
        return { ok: false, path: [], reason: 'Position or block inspection API is unavailable.' };
    }
    const maxNodes = Number.isInteger(options.maxNodes) ? Math.max(1, Math.min(options.maxNodes, MAX_PATH_NODES)) : MAX_PATH_NODES;
    const maxDistance = Number.isFinite(options.maxDistance) ? Math.max(1, Math.min(options.maxDistance, MAX_PATH_DISTANCE)) : MAX_PATH_DISTANCE;
    const start = { x: Math.floor(startPosition.x), y: Math.floor(startPosition.y), z: Math.floor(startPosition.z) };
    if (!isWalkable(bot, start.x, start.y, start.z)) {
        return { ok: false, path: [], reason: 'Current footing is unknown or unsafe.' };
    }

    const target = {
        x: Number(targetPosition.x),
        y: Number(targetPosition.y),
        z: Number(targetPosition.z)
    };
    const goalRadius = Number.isFinite(options.goalRadius) ? Math.max(0.25, Math.min(2.5, options.goalRadius)) : 2.5;
    const goalVerticalTolerance = Number.isFinite(options.goalVerticalTolerance)
        ? Math.max(0, Math.min(1, options.goalVerticalTolerance))
        : 1;
    const isGoal = node => Math.abs(node.y - target.y) <= goalVerticalTolerance &&
        Math.hypot(node.x + 0.5 - target.x, node.z + 0.5 - target.z) <= goalRadius;
    if (isGoal(start)) return { ok: true, path: [], nodesVisited: 0 };

    const queue = [start];
    let cursor = 0;
    const startKey = keyOf(start.x, start.y, start.z);
    const visited = new Set([startKey]);
    const parents = new Map();
    let goal = null;
    let nodesVisited = 0;

    while (cursor < queue.length && nodesVisited < maxNodes) {
        const current = queue[cursor++];
        nodesVisited++;
        const distance = Math.hypot(current.x - start.x, current.z - start.z);
        if (distance > maxDistance) continue;

        const neighbors = [];
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            for (const dy of [0, 1, -1]) {
                neighbors.push({ x: current.x + dx, y: current.y + dy, z: current.z + dz });
            }
        }
        for (const next of neighbors) {
            const nextKey = keyOf(next.x, next.y, next.z);
            if (visited.has(nextKey) || Math.hypot(next.x - start.x, next.z - start.z) > maxDistance) continue;
            if (!isWalkable(bot, next.x, next.y, next.z)) continue;
            visited.add(nextKey);
            parents.set(nextKey, keyOf(current.x, current.y, current.z));
            if (isGoal(next)) {
                goal = next;
                break;
            }
            queue.push(next);
        }
        if (goal) break;
    }

    if (!goal) {
        return {
            ok: false,
            path: [],
            nodesVisited,
            reason: nodesVisited >= maxNodes
                ? 'Safe path search reached its node limit.'
                : 'No safe walkable path to the owner was found within 20 blocks.'
        };
    }

    const path = [];
    let cursorKey = keyOf(goal.x, goal.y, goal.z);
    while (cursorKey !== startKey) {
        const [x, y, z] = cursorKey.split(',').map(Number);
        path.push({ x, y, z });
        cursorKey = parents.get(cursorKey);
        if (!cursorKey) return { ok: false, path: [], nodesVisited, reason: 'Path reconstruction failed.' };
    }
    path.reverse();
    return { ok: true, path, nodesVisited };
}

module.exports = { MAX_PATH_NODES, MAX_PATH_DISTANCE, isPassable, isSafeFloor, isWalkable, findSafePath };
