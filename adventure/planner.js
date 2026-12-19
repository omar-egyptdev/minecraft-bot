'use strict';

const ADVENTURE_GOALS = Object.freeze({
    EMERGENCY_STOP: 'emergency_stop',
    DISCONNECTED: 'disconnected',
    RECOVER: 'recover',
    EAT: 'eat',
    GET_FOOD: 'get_food',
    GET_WOOD: 'get_wood',
    CRAFT: 'craft',
    FOLLOW_OWNER: 'follow_owner',
    OBSERVE: 'observe'
});

const DEFAULTS = Object.freeze({
    foodThreshold: 12,
    foodReserve: 4,
    woodReserve: 8,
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
 * bounded executors in the application. Resource gathering is dispatched only
 * when explicitly enabled; mining, crafting and exploration remain future goals.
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
            actionable: state.gatheringEnabled === true && Number(state.nearbyFoodCount) > 0,
            priority: 95,
            reason: state.nearbyFoodCount > 0
                ? `Hunger is low, no ordinary food is ready in the hotbar, and ${Math.floor(state.nearbyFoodCount)} mature crop target(s) are visible.`
                : 'Hunger is low and no ordinary food is ready in the hotbar; no mature crop target is visible.',
            nearbyTargets: Math.max(0, Math.floor(finiteOr(state.nearbyFoodCount, 0))),
            blockedUntilGatheringExecutor: state.gatheringEnabled !== true
        };
    }

    const ownerDistance = finiteOr(state.ownerDistance);
    const continuingFollow = state.previousGoal === ADVENTURE_GOALS.FOLLOW_OWNER;
    const followExitDistance = Math.max(3.5, config.followDistance - 2.5);
    if (state.followOwner === true && (
        (ownerDistance !== null && ownerDistance > (continuingFollow ? followExitDistance : config.followDistance)) ||
        (ownerDistance === null && continuingFollow)
    )) {
        return {
            goal: ADVENTURE_GOALS.FOLLOW_OWNER,
            actionable: ownerDistance !== null,
            priority: 70,
            reason: ownerDistance === null
                ? 'Owner is temporarily out of view; holding the companion goal until they are visible again.'
                : 'Keep the owner within companion distance.'
        };
    }

    if (foodCount < config.foodReserve) {
        const nearbyFoodCount = Math.max(0, Math.floor(finiteOr(state.nearbyFoodCount, 0)));
        return {
            goal: ADVENTURE_GOALS.GET_FOOD,
            actionable: state.gatheringEnabled === true && Number(state.nearbyFoodCount) > 0,
            priority: 35,
            reason: nearbyFoodCount
                ? `Food reserve is below target; ${nearbyFoodCount} mature, safely approachable crop target(s) were found.`
                : 'Food reserve is below target; no safe mature crop target is currently visible.',
            nearbyTargets: nearbyFoodCount,
            blockedUntilGatheringExecutor: state.gatheringEnabled !== true
        };
    }

    const woodCount = Math.max(0, Math.floor(finiteOr(state.woodCount, config.woodReserve)));
    if (woodCount < config.woodReserve) {
        const nearbyWoodCount = Math.max(0, Math.floor(finiteOr(state.nearbyWoodCount, 0)));
        return {
            goal: ADVENTURE_GOALS.GET_WOOD,
            actionable: state.gatheringEnabled === true && Number(state.nearbyWoodCount) > 0,
            priority: 25,
            reason: nearbyWoodCount
                ? `Wood reserve is below target; ${nearbyWoodCount} tree candidate(s) with matching leaves and safe adjacent footing were found.`
                : 'Wood reserve is below target; no confirmed nearby tree candidate was found.',
            nearbyTargets: nearbyWoodCount,
            blockedUntilGatheringExecutor: state.gatheringEnabled !== true
        };
    }

    if (state.craftingActionable === true) {
        return {
            goal: ADVENTURE_GOALS.CRAFT,
            actionable: true,
            priority: 20,
            reason: state.craftingReason || 'A safe crafting progression step is available.'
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
                lastPlan = planAdventure({ ...state, previousGoal: lastGoal }, config);
            }
            const changed = lastPlan.goal !== lastGoal;
            lastGoal = lastPlan.goal;
            return { ...lastPlan, changed };
        }
    };
}

module.exports = { ADVENTURE_GOALS, DEFAULTS, planAdventure, createAdventureMode };
