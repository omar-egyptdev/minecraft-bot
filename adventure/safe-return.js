'use strict';

const { findSafePath } = require('../help/navigation');

const DEFAULT_MAX_DISTANCE = 20;
const DEFAULT_MAX_NODES = 600;
const DEFAULT_MAX_SESSION_MS = 20 * 60 * 1000;
const MAX_RETURN_ATTEMPTS = 3;
const RETURN_RETRY_MS = 5000;

function createSafeReturnState() {
    return {
        anchor: null,
        radius: 16,
        startedAt: 0,
        returnRequested: false,
        returnReason: '',
        returning: false,
        returned: false,
        failed: false,
        attempts: 0,
        retryAt: 0,
        lastError: ''
    };
}

function startSafeReturnSession(state, position, radius = 16, now = Date.now()) {
    if (!state || !position ||
        ![position.x, position.y, position.z].every(Number.isFinite)) return false;
    Object.assign(state, createSafeReturnState(), {
        anchor: {
            x: Math.floor(position.x),
            y: Math.floor(position.y),
            z: Math.floor(position.z)
        },
        radius: Number.isFinite(radius) ? Math.max(8, Math.min(20, Math.floor(radius))) : 16,
        startedAt: now
    });
    return true;
}

function resetSafeReturn(state) {
    if (!state) return;
    Object.assign(state, createSafeReturnState());
}

function getSafeReturnTrigger(state, metrics = {}, now = Date.now()) {
    if (!state?.anchor || state.returnRequested || state.returned || state.failed) return '';
    if (Number.isFinite(metrics.health) && metrics.health <= 8) return 'health is low';
    if (Number.isFinite(metrics.emptySlots) && metrics.emptySlots <= 0) return 'inventory is full';
    if (metrics.explorationExhausted === true) return 'the bounded exploration area is exhausted';
    const maxSessionMs = Number.isFinite(metrics.maxSessionMs)
        ? Math.max(60_000, Math.min(60 * 60 * 1000, metrics.maxSessionMs))
        : DEFAULT_MAX_SESSION_MS;
    if (state.startedAt > 0 && now - state.startedAt >= maxSessionMs) return 'the exploration time limit was reached';
    return '';
}

function requestSafeReturn(state, reason, now = Date.now()) {
    if (!state?.anchor || state.returned || state.failed) return false;
    if (!state.returnRequested) {
        state.returnRequested = true;
        state.returnReason = String(reason || 'safe return requested');
        state.retryAt = now;
        state.lastError = '';
    }
    return true;
}

function planSafeReturn(bot, state, options = {}) {
    if (!state?.returnRequested || !state.anchor || state.returned || state.failed) {
        return { ok: false, reason: 'No safe return is currently requested.' };
    }
    const maxDistance = Number.isFinite(options.maxDistance)
        ? Math.max(1, Math.min(DEFAULT_MAX_DISTANCE, options.maxDistance))
        : DEFAULT_MAX_DISTANCE;
    const maxNodes = Number.isInteger(options.maxNodes)
        ? Math.max(1, Math.min(DEFAULT_MAX_NODES, options.maxNodes))
        : DEFAULT_MAX_NODES;

    let route;
    try {
        route = findSafePath(bot, {
            x: state.anchor.x + 0.5,
            y: state.anchor.y,
            z: state.anchor.z + 0.5
        }, {
            maxDistance,
            maxNodes,
            goalRadius: 0.6,
            goalVerticalTolerance: 1
        });
    } catch (error) {
        route = { ok: false, path: [], reason: error.message || 'Safe return path planning failed.' };
    }

    if (!route?.ok || !Array.isArray(route.path)) {
        return { ok: false, reason: route?.reason || 'No safe return route was found.' };
    }

    const outsideBoundary = route.path.some(point =>
        Math.hypot(point.x - state.anchor.x, point.z - state.anchor.z) > state.radius + 0.5);
    if (outsideBoundary) {
        return { ok: false, reason: 'The return route would leave the configured exploration boundary.' };
    }

    state.returning = true;
    state.lastError = '';
    return {
        ok: true,
        path: route.path,
        nodesVisited: route.nodesVisited || 0,
        arrived: route.path.length === 0,
        target: {
            kind: 'safe_return',
            block: 'starting_point',
            position: { ...state.anchor },
            distance: route.path.length,
            standPositions: [{ ...state.anchor }],
            path: route.path
        }
    };
}

function markSafeReturnBlocked(state, reason, now = Date.now()) {
    if (!state?.returnRequested || state.returned || state.failed) return false;
    state.attempts++;
    state.returning = false;
    state.lastError = String(reason || 'Return route became unsafe.');
    if (state.attempts >= MAX_RETURN_ATTEMPTS) {
        state.failed = true;
        state.retryAt = 0;
    } else {
        state.retryAt = now + RETURN_RETRY_MS;
    }
    return true;
}

function markSafeReturnArrived(state) {
    if (!state?.returnRequested || state.failed) return false;
    state.returning = false;
    state.returned = true;
    state.retryAt = 0;
    state.lastError = '';
    return true;
}

function safeReturnStatus(state) {
    if (!state?.anchor) {
        return { active: false, requested: false, returning: false, returned: false, failed: false, attempts: 0 };
    }
    return {
        active: true,
        requested: state.returnRequested,
        returning: state.returning,
        returned: state.returned,
        failed: state.failed,
        reason: state.returnReason,
        attempts: state.attempts,
        retryAt: state.retryAt,
        lastError: state.lastError,
        anchor: { ...state.anchor },
        radius: state.radius
    };
}

module.exports = {
    DEFAULT_MAX_DISTANCE,
    DEFAULT_MAX_NODES,
    DEFAULT_MAX_SESSION_MS,
    MAX_RETURN_ATTEMPTS,
    RETURN_RETRY_MS,
    createSafeReturnState,
    startSafeReturnSession,
    resetSafeReturn,
    getSafeReturnTrigger,
    requestSafeReturn,
    planSafeReturn,
    markSafeReturnBlocked,
    markSafeReturnArrived,
    safeReturnStatus
};
