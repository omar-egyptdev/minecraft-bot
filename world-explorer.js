'use strict';

const DEFAULT_PROBE_DELAY_MS = 12000;
const DEFAULT_RETRY_DELAY_MS = 5000;
const WAYPOINTS_PER_LEG = 6;

function createWorldExplorerState(options = {}) {
    return {
        phase: 'waiting',
        probeStartedAt: 0,
        nextProbeAt: 0,
        probeDelayMs: Number.isFinite(options.probeDelayMs) ? Math.max(1000, options.probeDelayMs) : DEFAULT_PROBE_DELAY_MS,
        retryDelayMs: Number.isFinite(options.retryDelayMs) ? Math.max(1000, options.retryDelayMs) : DEFAULT_RETRY_DELAY_MS,
        waypointsInLeg: 0,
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

function recordWaypoint(state) {
    if (!state) return false;
    state.waypointsInLeg += 1;
    if (state.waypointsInLeg < WAYPOINTS_PER_LEG) return false;
    state.waypointsInLeg = 0;
    return true;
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
        waypointsPerLeg: WAYPOINTS_PER_LEG
    };
}

module.exports = {
    DEFAULT_PROBE_DELAY_MS,
    DEFAULT_RETRY_DELAY_MS,
    WAYPOINTS_PER_LEG,
    createWorldExplorerState,
    tickPresence,
    playerJoined,
    recordWaypoint,
    stopWorldExplorer,
    worldExplorerStatus
};
