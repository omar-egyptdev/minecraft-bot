'use strict';

const ADVENTURE_GOALS = Object.freeze({
    EMERGENCY_STOP: 'emergency_stop',
    DISCONNECTED: 'disconnected',
    RECOVER: 'recover',
    EAT: 'eat',
    GET_FOOD: 'get_food',
    FOLLOW_OWNER: 'follow_owner',
    OBSERVE: 'observe'
});

const DEFAULTS = Object.freeze({
    foodThreshold: 12,
    foodReserve: 4,
    followDistance: 6
});

function finiteOr(value, fallback = null) {
    if (value === null || value === undefined || value === '') return fallback;
    return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

/**
 * Deterministic first-stage Adventure planner.
 *
 * This module deliberately chooses only goals whose actions already have safe,
 * bounded executors in the application. Gathering, mining, crafting and
 * exploration are reported as future progression needs, never dispatched
 * until their executors and verification tests exist.
 */
function planAdventure(state = {}, options = {}) {
    const config = { ...DEFAULTS, ...options };
    if (state.emergencyStopped === true) {
        return { goal: ADVENTURE_GOALS.EMERGENCY_STOP, actionable: false, reason: 'Emergency stop is active.' };
    }
    if (state.spawned !== true) {
        return { goal: ADVENTURE_GOALS.DISCONNECTED, actionable: false, reason: 'Waiting for a spawned bot.' };
    }
    if (finiteOr(state.health, 20) <= 0) {
        return { goal: ADVENTURE_GOALS.RECOVER, actionable: false, reason: 'The bot is dead; waiting for respawn.' };
    }

    const food = finiteOr(state.food, 20);
    const foodCount = Math.max(0, Math.floor(finiteOr(state.foodCount, 0)));
    if (food !== null && food <= config.foodThreshold) {
        if (state.hasHotbarFood === true) {
            return { goal: ADVENTURE_GOALS.EAT, actionable: true, priority: 100, reason: 'Hunger is below the configured safety threshold.' };
        }
        return {
            goal: ADVENTURE_GOALS.GET_FOOD,
            actionable: false,
            priority: 95,
            reason: 'Hunger is low and no ordinary food is ready in the hotbar.',
            blockedUntilGatheringExecutor: true
        };
    }

    const ownerDistance = finiteOr(state.ownerDistance);
    if (state.followOwner === true && ownerDistance !== null && ownerDistance > config.followDistance) {
        return { goal: ADVENTURE_GOALS.FOLLOW_OWNER, actionable: true, priority: 70, reason: 'Keep the owner within companion distance.' };
    }

    if (foodCount < config.foodReserve) {
        return {
            goal: ADVENTURE_GOALS.GET_FOOD,
            actionable: false,
            priority: 35,
            reason: 'Food reserve is below target.',
            blockedUntilGatheringExecutor: true
        };
    }

    return {
        goal: ADVENTURE_GOALS.OBSERVE,
        actionable: true,
        priority: 10,
        reason: 'No urgent survival or companion goal is currently needed.'
    };
}

function createAdventureMode(options = {}) {
    const config = { ...DEFAULTS, ...options };
    let paused = false;
    let lastGoal = null;
    let lastPlan = null;

    return {
        get paused() { return paused; },
        get lastGoal() { return lastGoal; },
        get lastPlan() { return lastPlan ? { ...lastPlan } : null; },
        pause() { paused = true; },
        resume() { paused = false; },
        reset() { lastGoal = null; lastPlan = null; },
        plan(state) {
            if (paused) {
                lastPlan = { goal: ADVENTURE_GOALS.EMERGENCY_STOP, actionable: false, reason: 'Adventure Mode is paused.' };
            } else {
                lastPlan = planAdventure(state, config);
            }
            const changed = lastPlan.goal !== lastGoal;
            lastGoal = lastPlan.goal;
            return { ...lastPlan, changed };
        }
    };
}

module.exports = { ADVENTURE_GOALS, DEFAULTS, planAdventure, createAdventureMode };
