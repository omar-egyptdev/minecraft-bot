'use strict';

const { findSafePath, isWalkable } = require('../help/navigation');

const DEFAULT_RADIUS = 16;
const MAX_RADIUS = 20;
// Keep the first eight indices stable: the AI compass mapping uses them.
const OFFSETS = Object.freeze([
    [6, 0], [-6, 0], [0, 6], [0, -6],
    [8, 8], [8, -8], [-8, 8], [-8, -8],
    [3, 0], [-3, 0], [0, 3], [0, -3],
    [12, 0], [-12, 0], [0, 12], [0, -12],
    // The original survey stopped at 12 blocks despite allowing a 20-block radius.
    // These outer-ring candidates let the bot find a way around nearby obstructions.
    [16, 0], [-16, 0], [0, 16], [0, -16],
    [14, 14], [14, -14], [-14, 14], [-14, -14]
]);
const MAX_CANDIDATES = OFFSETS.length;

function clampRadius(value) {
    return Number.isFinite(value) ? Math.max(8, Math.min(MAX_RADIUS, Math.floor(value))) : DEFAULT_RADIUS;
}

function positionKey(position) {
    return [position.x, position.y, position.z].join(',');
}

function withinRadius(position, anchor, radius) {
    return Math.hypot(position.x - anchor.x, position.z - anchor.z) <= radius;
}

function createExplorationState() {
    return {
        anchor: null,
        radius: DEFAULT_RADIUS,
        visited: [],
        failed: [],
        cursor: 0,
        activeTarget: null
    };
}

function startExploration(state, position, radius = DEFAULT_RADIUS) {
    if (!state || !position || ![position.x, position.y, position.z].every(Number.isFinite)) return false;
    state.anchor = {
        x: Math.floor(position.x),
        y: Math.floor(position.y),
        z: Math.floor(position.z)
    };
    state.radius = clampRadius(radius);
    state.visited = [];
    state.failed = [];
    state.cursor = 0;
    state.activeTarget = null;
    return true;
}

function planExplorationTarget(bot, state, options = {}) {
    if (!state?.anchor || !bot?.entity?.position || typeof bot.blockAt !== 'function') {
        return { ok: false, reason: 'Exploration has no valid starting position or world inspection API.' };
    }
    if (state.activeTarget) return { ok: true, target: state.activeTarget, reused: true };

    const maxDistance = Number.isFinite(options.maxDistance)
        ? Math.max(1, Math.min(20, options.maxDistance))
        : 20;
    const maxNodes = Number.isInteger(options.maxNodes)
        ? Math.max(1, Math.min(600, options.maxNodes))
        : 600;
    const avoided = new Set((Array.isArray(options.avoidPositions) ? options.avoidPositions : [])
        .filter(position => position && [position.x, position.y, position.z].every(Number.isFinite))
        .map(position => Math.floor(position.x) + ',' + Math.floor(position.z)));

    // A failed start-footing check is a transient navigation blocker, not proof
    // that every candidate in the survey has been visited or ruled out.
    const start = bot.entity.position;
    if (!isWalkable(bot, Math.floor(start.x), Math.floor(start.y), Math.floor(start.z))) {
        return { ok: false, exhausted: false, reason: 'Current footing is unknown or unsafe; waiting for a safe starting position.' };
    }

    // First survey the current elevation as before. Only if that bounded
    // survey has no reachable target do a wider vertical recovery pass; this
    // helps a bot in a shallow depression/cave find walkable higher ground
    // without digging, jumping blindly, or increasing the normal scan cost.
    const verticalPasses = [
        [0, 1, -1, 2, -2],
        [3, -3, 4, -4, 6, -6, 8, -8, 10, -10, 12, -12]
    ];
    for (const verticalOffsets of verticalPasses) {
        for (let attempt = 0; attempt < MAX_CANDIDATES; attempt++) {
            const index = state.cursor % MAX_CANDIDATES;
            state.cursor = (index + 1) % MAX_CANDIDATES;
            const [dx, dz] = OFFSETS[index];
            const x = state.anchor.x + dx;
            const z = state.anchor.z + dz;
            const horizontal = Math.hypot(dx, dz);
            if (horizontal > state.radius - 1) continue;

            let candidate = null;
            for (const dy of verticalOffsets) {
                const position = { x, y: state.anchor.y + dy, z };
                const key = positionKey(position);
                if (state.visited.includes(key) || state.failed.includes(key) || avoided.has(Math.floor(position.x) + ',' + Math.floor(position.z))) continue;
                try {
                    if (isWalkable(bot, position.x, position.y, position.z)) {
                        candidate = position;
                        break;
                    }
                } catch {}
            }
            if (!candidate) continue;

            let route;
            try {
                route = findSafePath(bot, {
                    x: candidate.x + 0.5,
                    y: candidate.y,
                    z: candidate.z + 0.5
                }, {
                    maxDistance,
                    maxNodes,
                    goalRadius: 0.35,
                    goalVerticalTolerance: 0.55
                });
            } catch {
                route = { ok: false, path: [], reason: 'Safe route planning failed.' };
            }
            if (!route.ok || !Array.isArray(route.path) ||
                route.path.some(point => !withinRadius(point, state.anchor, state.radius)) ||
                !withinRadius(candidate, state.anchor, state.radius)) {
                // One unreachable candidate must not prevent trying the remaining
                // safe candidates in this survey. Remember it and continue.
                if (!state.failed.includes(positionKey(candidate))) state.failed.push(positionKey(candidate));
                continue;
            }

            const target = {
                kind: 'exploration',
                block: 'safe_waypoint',
                position: candidate,
                distance: Math.round(Math.hypot(horizontal, candidate.y - start.y) * 10) / 10,
                standPositions: [candidate],
                path: route.path,
                key: positionKey(candidate)
            };
            state.activeTarget = target;
            return { ok: true, target, nodesVisited: route.nodesVisited || 0,
                recoveryElevation: verticalOffsets !== verticalPasses[0] };
        }
    }

    return {
        ok: false,
        exhausted: true,
        reason: 'All bounded exploration waypoints have been visited, ruled out, or are outside the configured radius.'
    };
}

function markExplorationVisited(state, target) {
    if (!state || !target?.position) return false;
    const key = positionKey(target.position);
    if (!state.visited.includes(key)) state.visited.push(key);
    state.activeTarget = null;
    return true;
}

function markExplorationFailed(state, target) {
    if (!state || !target?.position) return false;
    const key = positionKey(target.position);
    if (!state.failed.includes(key)) state.failed.push(key);
    state.activeTarget = null;
    return true;
}

function resetExploration(state) {
    if (!state) return;
    state.anchor = null;
    state.visited = [];
    state.failed = [];
    state.cursor = 0;
    state.activeTarget = null;
}

function explorationStatus(state) {
    return {
        active: Boolean(state?.anchor),
        anchor: state?.anchor ? { ...state.anchor } : null,
        radius: state?.radius || DEFAULT_RADIUS,
        visited: state?.visited?.length || 0,
        failed: state?.failed?.length || 0,
        totalWaypoints: MAX_CANDIDATES
    };
}

module.exports = {
    DEFAULT_RADIUS,
    MAX_RADIUS,
    MAX_CANDIDATES,
    clampRadius,
    createExplorationState,
    startExploration,
    planExplorationTarget,
    markExplorationVisited,
    markExplorationFailed,
    resetExploration,
    explorationStatus
};
