'use strict';

const DEFAULT_PROBE_DELAY_MS = 12000;
const DEFAULT_RETRY_DELAY_MS = 5000;
const WAYPOINTS_PER_LEG = 6;
const MAX_WAYPOINT_HISTORY = 64;
const MAX_FAILED_HISTORY = 32;
const COMPASS_DIRECTIONS = Object.freeze(['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']);

function parseWorldExplorerDirection(content) {
    if (typeof content !== 'string') return null;
    const text = content.trim().replace(/^`{3}(?:json)?\s*/i, '').replace(/\s*`{3}$/i, '');
    try {
        const parsed = JSON.parse(text);
        const direction = typeof parsed?.direction === 'string' ? parsed.direction.toLowerCase() : '';
        return COMPASS_DIRECTIONS.includes(direction) ? direction : null;
    } catch {
        return null;
    }
}


function createWorldExplorerState(options = {}) {
    return {
        phase: 'waiting',
        probeStartedAt: 0,
        nextProbeAt: 0,
        probeDelayMs: Number.isFinite(options.probeDelayMs) ? Math.max(1000, options.probeDelayMs) : DEFAULT_PROBE_DELAY_MS,
        retryDelayMs: Number.isFinite(options.retryDelayMs) ? Math.max(1000, options.retryDelayMs) : DEFAULT_RETRY_DELAY_MS,
        waypointsInLeg: 0,
        visitedWaypoints: [],
        failedWaypoints: [],
        lastPlayerCount: 0,
        lastConversationAt: 0
    };
}

function tickPresence(state, onlinePlayers = [], now = Date.now()) {
    if (!state) return { action: 'none' };
    const players = Array.isArray(onlinePlayers) ? onlinePlayers.filter(Boolean) : [];

    if (state.phase === 'exploring') return { action: 'none' };

    if (state.phase === 'probing') {
        if (players.length) {
            state.phase = 'waiting';
            state.probeStartedAt = 0;
            state.nextProbeAt = now + state.retryDelayMs;
            return { action: 'cancel', players };
        }
        if (now - state.probeStartedAt >= state.probeDelayMs) {
            state.phase = 'exploring';
            state.probeStartedAt = 0;
            return { action: 'explore' };
        }
        return { action: 'none' };
    }

    if (players.length) {
        state.nextProbeAt = now + state.retryDelayMs;
        return { action: 'none' };
    }
    if (now >= state.nextProbeAt) {
        state.phase = 'probing';
        state.probeStartedAt = now;
        return { action: 'ask' };
    }
    return { action: 'none' };
}

function playerJoined(state, now = Date.now()) {
    if (!state) return 'none';
    if (state.phase === 'probing') {
        state.phase = 'waiting';
        state.probeStartedAt = 0;
        state.nextProbeAt = now + state.retryDelayMs;
        return 'cancelled_probe';
    }
    return state.phase === 'exploring' ? 'conversation' : 'none';
}

function rememberPosition(list, position, limit) {
    if (!Array.isArray(list) || !position || ![position.x, position.y, position.z].every(Number.isFinite)) return;
    const key = [Math.floor(position.x), Math.floor(position.y), Math.floor(position.z)].join(',');
    const existing = list.findIndex(item => [item.x, item.y, item.z].join(',') === key);
    if (existing >= 0) list.splice(existing, 1);
    list.push({ x: Math.floor(position.x), y: Math.floor(position.y), z: Math.floor(position.z) });
    while (list.length > limit) list.shift();
}

function recordWaypoint(state, position) {
    if (!state) return false;
    rememberPosition(state.visitedWaypoints, position, MAX_WAYPOINT_HISTORY);
    state.waypointsInLeg += 1;
    if (state.waypointsInLeg < WAYPOINTS_PER_LEG) return false;
    state.waypointsInLeg = 0;
    return true;
}

function recordFailedWaypoint(state, position) {
    if (!state) return;
    rememberPosition(state.failedWaypoints, position, MAX_FAILED_HISTORY);
}

function getAvoidedWaypoints(state) {
    if (!state) return [];
    return [...state.visitedWaypoints, ...state.failedWaypoints].map(position => ({ ...position }));
}

function notePlayerCount(state, count, now = Date.now()) {
    if (!state) return { changed: false, becameEmpty: false };
    const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
    const previous = state.lastPlayerCount;
    state.lastPlayerCount = safeCount;
    if (previous > 0 && safeCount === 0) {
        if (state.phase !== 'exploring') {
            state.phase = 'waiting';
            state.probeStartedAt = 0;
            state.nextProbeAt = Math.max(state.nextProbeAt || 0, now + state.retryDelayMs);
        }
        return { changed: true, becameEmpty: true };
    }
    return { changed: previous !== safeCount, becameEmpty: false };
}

function stopWorldExplorer(state, now = Date.now()) {
    if (!state) return;
    state.phase = 'waiting';
    state.probeStartedAt = 0;
    state.nextProbeAt = now + state.retryDelayMs;
    state.waypointsInLeg = 0;
}

function worldExplorerStatus(state) {
    return {
        phase: state?.phase || 'waiting',
        waypointsInLeg: state?.waypointsInLeg || 0,
        waypointsPerLeg: WAYPOINTS_PER_LEG,
        visitedWaypoints: state?.visitedWaypoints?.length || 0,
        failedWaypoints: state?.failedWaypoints?.length || 0,
        onlinePlayers: state?.lastPlayerCount || 0
    };
}

module.exports = {
    DEFAULT_PROBE_DELAY_MS,
    DEFAULT_RETRY_DELAY_MS,
    WAYPOINTS_PER_LEG,
    MAX_WAYPOINT_HISTORY,
    MAX_FAILED_HISTORY,
    COMPASS_DIRECTIONS,
    parseWorldExplorerDirection,
    createWorldExplorerState,
    tickPresence,
    playerJoined,
    recordWaypoint,
    recordFailedWaypoint,
    getAvoidedWaypoints,
    notePlayerCount,
    stopWorldExplorer,
    worldExplorerStatus
};
