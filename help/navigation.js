'use strict';

const MAX_PATH_NODES = 600;
const MAX_PATH_DISTANCE = 20;
const HAZARDS = /(?:lava|water|fire|cactus|magma|campfire|powder_snow|sweet_berry_bush|cobweb|wither_rose|pointed_dripstone)/;
const RECENTLY_BLOCKED = new Map();
const BLOCKED_MEMORY_TTL_MS = 30000;
const MAX_BLOCKED_MEMORY = 128;
const TERRAIN_COSTS = [
    [/soul_sand|soul_soil/, 1.8], [/honey_block/, 1.5],
    [/ice|packed_ice|blue_ice/, 0.65], [/slime_block/, 0.8],
    [/farmland|dirt_path/, 0.15], [/leaves/, 0.2]
];

function keyOf(x, y, z) { return x + ',' + y + ',' + z; }

function isPassable(block) {
    return Boolean(block && !HAZARDS.test(block.name || '') &&
        (block.boundingBox === 'empty' || block.name === 'air' ||
            block.name === 'cave_air' || block.name === 'void_air'));
}

function isSafeFloor(block) {
    return Boolean(block && block.boundingBox === 'block' && !HAZARDS.test(block.name || ''));
}

function createBlockReader(bot) {
    const cache = new Map();
    const VectorClass = bot?.entity?.position?.constructor;
    return (x, y, z) => {
        const key = keyOf(x, y, z);
        if (cache.has(key)) return cache.get(key);
        if (typeof bot?.blockAt !== 'function' || typeof VectorClass !== 'function') return null;
        const block = bot.blockAt(new VectorClass(x, y, z)) || null;
        cache.set(key, block);
        return block;
    };
}

function rememberUnsafeWaypoint(x, y, z, now = Date.now()) {
    const key = keyOf(x, y, z);
    for (const [entry, at] of RECENTLY_BLOCKED) {
        if (now - at > BLOCKED_MEMORY_TTL_MS) RECENTLY_BLOCKED.delete(entry);
    }
    RECENTLY_BLOCKED.delete(key);
    RECENTLY_BLOCKED.set(key, now);
    while (RECENTLY_BLOCKED.size > MAX_BLOCKED_MEMORY) {
        RECENTLY_BLOCKED.delete(RECENTLY_BLOCKED.keys().next().value);
    }
}

function isRecentlyBlocked(x, y, z, now = Date.now()) {
    const key = keyOf(x, y, z);
    const at = RECENTLY_BLOCKED.get(key);
    if (at === undefined) return false;
    if (now - at > BLOCKED_MEMORY_TTL_MS) { RECENTLY_BLOCKED.delete(key); return false; }
    return true;
}

function isWalkableWith(readBlock, x, y, z) {
    return isPassable(readBlock(x, y, z)) &&
        isPassable(readBlock(x, y + 1, z)) &&
        isSafeFloor(readBlock(x, y - 1, z));
}

function isWalkable(bot, x, y, z) {
    if (!bot?.entity?.position) return false;
    return isWalkableWith(createBlockReader(bot), x, y, z);
}

function scanNearbyTerrain(readBlock, center, radius = 2) {
    const profile = { radius, surfaces: {}, hazards: 0, unknown: 0, sampled: 0 };
    const safeRadius = Math.max(1, Math.min(3, radius));
    for (let dx = -safeRadius; dx <= safeRadius; dx++) {
        for (let dz = -safeRadius; dz <= safeRadius; dz++) {
            const floor = readBlock(center.x + dx, center.y - 1, center.z + dz);
            const feet = readBlock(center.x + dx, center.y, center.z + dz);
            const head = readBlock(center.x + dx, center.y + 1, center.z + dz);
            profile.sampled++;
            if (!floor || !feet || !head) { profile.unknown++; continue; }
            if (HAZARDS.test(floor.name || '') || HAZARDS.test(feet.name || '') || HAZARDS.test(head.name || '')) {
                profile.hazards++;
            }
            const surface = floor.name || 'unknown';
            profile.surfaces[surface] = (profile.surfaces[surface] || 0) + 1;
        }
    }
    return profile;
}

function getElevationAction(currentY, waypointY) {
    if (!Number.isFinite(currentY) || !Number.isFinite(waypointY)) return 'none';
    if (waypointY > currentY + 0.15) return 'jump';
    if (waypointY < currentY - 0.55) return 'descend';
    return 'none';
}

function terrainPenalty(floor) {
    if (!floor?.name) return 0;
    for (const [pattern, penalty] of TERRAIN_COSTS) {
        if (pattern.test(floor.name)) return penalty;
    }
    return 0;
}

class MinHeap {
    constructor() { this.items = []; }
    get size() { return this.items.length; }
    push(value) {
        const items = this.items;
        items.push(value);
        let index = items.length - 1;
        while (index > 0) {
            const parent = (index - 1) >> 1;
            if (items[parent].score <= value.score) break;
            items[index] = items[parent];
            index = parent;
        }
        items[index] = value;
    }
    pop() {
        const items = this.items;
        if (!items.length) return null;
        const first = items[0];
        const last = items.pop();
        if (items.length) {
            let index = 0;
            while (true) {
                const left = index * 2 + 1;
                const right = left + 1;
                if (left >= items.length) break;
                const child = right < items.length && items[right].score < items[left].score ? right : left;
                if (items[child].score >= last.score) break;
                items[index] = items[child];
                index = child;
            }
            items[index] = last;
        }
        return first;
    }
}

function heuristic(node, target) {
    return Math.hypot(node.x + 0.5 - target.x, node.z + 0.5 - target.z) +
        Math.abs(node.y - target.y) * 0.7;
}

function findSafePath(bot, targetPosition, options = {}) {
    const startPosition = bot?.entity?.position;
    if (!startPosition || !targetPosition || typeof bot.blockAt !== 'function') {
        return { ok: false, path: [], reason: 'Position or block inspection API is unavailable.' };
    }
    const maxNodes = Number.isInteger(options.maxNodes)
        ? Math.max(1, Math.min(options.maxNodes, MAX_PATH_NODES)) : MAX_PATH_NODES;
    const maxDistance = Number.isFinite(options.maxDistance)
        ? Math.max(1, Math.min(options.maxDistance, MAX_PATH_DISTANCE)) : MAX_PATH_DISTANCE;
    const start = { x: Math.floor(startPosition.x), y: Math.floor(startPosition.y), z: Math.floor(startPosition.z) };
    const readBlock = createBlockReader(bot);
    const terrainProfile = scanNearbyTerrain(readBlock, { x: start.x, y: start.y, z: start.z }, 2);
    if (!isWalkableWith(readBlock, start.x, start.y, start.z)) {
        return { ok: false, path: [], reason: 'Current footing is unknown or unsafe.' };
    }
    const target = { x: Number(targetPosition.x), y: Number(targetPosition.y), z: Number(targetPosition.z) };
    if (![target.x, target.y, target.z].every(Number.isFinite)) {
        return { ok: false, path: [], reason: 'Target position is invalid.' };
    }
    const goalRadius = Number.isFinite(options.goalRadius)
        ? Math.max(0.25, Math.min(2.5, options.goalRadius)) : 2.5;
    const goalVerticalTolerance = Number.isFinite(options.goalVerticalTolerance)
        ? Math.max(0, Math.min(1, options.goalVerticalTolerance)) : 1;
    const isGoal = node => Math.abs(node.y - target.y) <= goalVerticalTolerance &&
        Math.hypot(node.x + 0.5 - target.x, node.z + 0.5 - target.z) <= goalRadius;
    if (isGoal(start)) return { ok: true, path: [], nodesVisited: 0, totalCost: 0, terrain: terrainProfile };

    const startKey = keyOf(start.x, start.y, start.z);
    const open = new MinHeap();
    open.push({ ...start, score: heuristic(start, target) });
    const costs = new Map([[startKey, 0]]);
    const parents = new Map();
    const closed = new Set();
    let goal = null;
    let nodesVisited = 0;

    while (open.size && nodesVisited < maxNodes) {
        const current = open.pop();
        const currentKey = keyOf(current.x, current.y, current.z);
        if (closed.has(currentKey)) continue;
        closed.add(currentKey);
        nodesVisited++;
        if (isGoal(current)) { goal = current; break; }

        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            for (const dy of [0, 1, -1]) {
                const next = { x: current.x + dx, y: current.y + dy, z: current.z + dz };
                if (Math.hypot(next.x - start.x, next.z - start.z) > maxDistance) continue;
                const nextKey = keyOf(next.x, next.y, next.z);
                if (closed.has(nextKey) || isRecentlyBlocked(next.x, next.y, next.z) ||
                    !isWalkableWith(readBlock, next.x, next.y, next.z)) continue;
                const stepCost = 1 + (dy === 0 ? 0 : 0.7) + terrainPenalty(readBlock(next.x, next.y - 1, next.z));
                const nextCost = costs.get(currentKey) + stepCost;
                if (nextCost >= (costs.get(nextKey) ?? Infinity)) continue;
                costs.set(nextKey, nextCost);
                parents.set(nextKey, currentKey);
                open.push({ ...next, score: nextCost + heuristic(next, target) });
            }
        }
    }

    if (!goal) return {
        ok: false, path: [], nodesVisited, terrain: terrainProfile,
        reason: nodesVisited >= maxNodes ? 'Safe path search reached its node limit.' :
            'No safe walkable path to the target was found within the search radius.'
    };

    const path = [];
    let cursorKey = keyOf(goal.x, goal.y, goal.z);
    while (cursorKey !== startKey) {
        const [x, y, z] = cursorKey.split(',').map(Number);
        path.push({ x, y, z });
        cursorKey = parents.get(cursorKey);
        if (!cursorKey) return { ok: false, path: [], nodesVisited, reason: 'Path reconstruction failed.' };
    }
    path.reverse();
    return { ok: true, path, nodesVisited, totalCost: costs.get(keyOf(goal.x, goal.y, goal.z)), terrain: terrainProfile };
}

// Advance through waypoints as the bot passes them, including points skipped by lookahead steering.
function advanceNavigationPathIndex(path, index, position, radius = 0.8, verticalTolerance = 0.55) {
    if (!Array.isArray(path) || !position || ![position.x, position.y, position.z].every(Number.isFinite)) return index;
    let nextIndex = Math.max(0, Math.min(path.length, Number.isInteger(index) ? index : 0));
    const safeRadius = Number.isFinite(radius) ? Math.max(0.2, Math.min(1.5, radius)) : 0.8;
    const safeVerticalTolerance = Number.isFinite(verticalTolerance) ? Math.max(0, Math.min(1.5, verticalTolerance)) : 0.55;
    while (nextIndex < path.length) {
        const waypoint = path[nextIndex];
        let waypointRadius = safeRadius;
        if (nextIndex > 0 && nextIndex < path.length - 1) {
            const previous = path[nextIndex - 1];
            const following = path[nextIndex + 1];
            const previousDirection = [Math.sign(waypoint.x - previous.x), Math.sign(waypoint.z - previous.z), Math.sign(waypoint.y - previous.y)];
            const nextDirection = [Math.sign(following.x - waypoint.x), Math.sign(following.z - waypoint.z), Math.sign(following.y - waypoint.y)];
            if (previousDirection.some((value, axis) => value !== nextDirection[axis])) waypointRadius = Math.min(waypointRadius, 0.45);
        }
        const horizontalDistance = Math.hypot(position.x - (waypoint.x + 0.5), position.z - (waypoint.z + 0.5));
        if (horizontalDistance >= waypointRadius || Math.abs(position.y - waypoint.y) >= safeVerticalTolerance) break;
        nextIndex++;
    }
    return nextIndex;
}

// Skip intermediate points only on a straight, level segment; never cut corners.
function getLookaheadWaypoint(path, index, lookAhead = 2) {
    if (!Array.isArray(path) || !path.length) return null;
    const start = Math.max(0, Math.min(path.length - 1, Number.isInteger(index) ? index : 0));
    let selected = path[start];
    const first = path[start + 1];
    if (!first || first.y !== selected.y) return selected;
    const directionX = Math.sign(first.x - selected.x);
    const directionZ = Math.sign(first.z - selected.z);
    const limit = Math.max(1, Math.min(3, Number.isInteger(lookAhead) ? lookAhead : 2));
    for (let i = start + 1; i < Math.min(path.length, start + limit); i++) {
        const candidate = path[i];
        if (candidate.y !== selected.y ||
            Math.sign(candidate.x - selected.x) !== directionX ||
            Math.sign(candidate.z - selected.z) !== directionZ) break;
        selected = candidate;
    }
    return selected;
}

function createNavigationProgressTracker() {
    return { lastPosition: null, lastProgressAt: 0, recoveryUntil: 0, lastRecoveryAt: 0, recoverySide: 1 };
}

// Called from the existing autonomous tick; no timer or world scan is added.
function observeNavigationProgress(tracker, position, now = Date.now()) {
    if (!tracker || !position || ![position.x, position.y, position.z].every(Number.isFinite)) {
        return { stuck: false, recovering: false, recovered: false };
    }
    if (tracker.recoveryUntil && now < tracker.recoveryUntil) {
        return { stuck: true, recovering: true, recoverySide: tracker.recoverySide };
    }
    if (tracker.recoveryUntil && now >= tracker.recoveryUntil) {
        tracker.recoveryUntil = 0;
        tracker.lastPosition = { x: position.x, y: position.y, z: position.z };
        tracker.lastProgressAt = now;
        return { stuck: false, recovering: false, recovered: true };
    }
    if (!tracker.lastPosition) {
        tracker.lastPosition = { x: position.x, y: position.y, z: position.z };
        tracker.lastProgressAt = now;
        return { stuck: false, recovering: false, recovered: false };
    }
    const moved = Math.hypot(position.x - tracker.lastPosition.x, position.z - tracker.lastPosition.z) +
        Math.abs(position.y - tracker.lastPosition.y) * 0.5;
    if (moved >= 0.18) {
        tracker.lastPosition = { x: position.x, y: position.y, z: position.z };
        tracker.lastProgressAt = now;
        return { stuck: false, recovering: false, recovered: false };
    }
    if (now - tracker.lastProgressAt >= 2500 && now - tracker.lastRecoveryAt >= 3500) {
        tracker.lastRecoveryAt = now;
        tracker.recoveryUntil = now + 350;
        tracker.recoverySide *= -1;
        return { stuck: true, recovering: true, recoverySide: tracker.recoverySide };
    }
    return { stuck: false, recovering: false, recovered: false };
}

module.exports = {
    MAX_PATH_NODES, MAX_PATH_DISTANCE, isPassable, isSafeFloor,
    isWalkable, findSafePath, getLookaheadWaypoint, advanceNavigationPathIndex, scanNearbyTerrain, getElevationAction,
    createNavigationProgressTracker, observeNavigationProgress,
    rememberUnsafeWaypoint
};
