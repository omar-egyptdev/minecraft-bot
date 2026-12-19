'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ADVENTURE_GOALS, planAdventure, createAdventureMode } = require('../adventure/planner');

test('emergency stop always wins over all other goals', () => {
    const plan = planAdventure({
        spawned: true, emergencyStopped: true, health: 20, food: 2,
        hasHotbarFood: true, followOwner: true, ownerDistance: 30
    });
    assert.equal(plan.goal, ADVENTURE_GOALS.EMERGENCY_STOP);
    assert.equal(plan.actionable, false);
});

test('planner waits for a spawned bot', () => {
    const plan = planAdventure({ spawned: false, food: 20 });
    assert.equal(plan.goal, ADVENTURE_GOALS.DISCONNECTED);
});

test('low hunger chooses eating when ordinary hotbar food exists', () => {
    const plan = planAdventure({ spawned: true, health: 20, food: 7, hasHotbarFood: true });
    assert.equal(plan.goal, ADVENTURE_GOALS.EAT);
    assert.equal(plan.actionable, true);
});

test('low hunger without hotbar food requests food gathering but does not execute it', () => {
    const plan = planAdventure({ spawned: true, health: 20, food: 7, hasHotbarFood: false });
    assert.equal(plan.goal, ADVENTURE_GOALS.GET_FOOD);
    assert.equal(plan.actionable, false);
    assert.equal(plan.blockedUntilGatheringExecutor, true);
});

test('opt-in gathering makes visible resource goals actionable', () => {
    const food = planAdventure({
        spawned: true, health: 20, food: 18, foodCount: 1,
        nearbyFoodCount: 2, gatheringEnabled: true
    });
    assert.equal(food.goal, ADVENTURE_GOALS.GET_FOOD);
    assert.equal(food.actionable, true);
    assert.equal(food.blockedUntilGatheringExecutor, false);

    const wood = planAdventure({
        spawned: true, health: 20, food: 20, foodCount: 8,
        woodCount: 1, nearbyWoodCount: 1, gatheringEnabled: true
    });
    assert.equal(wood.goal, ADVENTURE_GOALS.GET_WOOD);
    assert.equal(wood.actionable, true);
    assert.equal(wood.blockedUntilGatheringExecutor, false);
});

test('owner proximity is maintained after urgent survival needs', () => {
    const plan = planAdventure({
        spawned: true, health: 20, food: 18, foodCount: 8,
        followOwner: true, ownerDistance: 12
    });
    assert.equal(plan.goal, ADVENTURE_GOALS.FOLLOW_OWNER);
    assert.equal(plan.actionable, true);
});

test('planner requests food gathering when the food reserve is low and reports safe crop targets', () => {
    const plan = planAdventure({
        spawned: true, health: 20, food: 18, foodCount: 1,
        woodCount: 8, nearbyFoodCount: 2
    });
    assert.equal(plan.goal, ADVENTURE_GOALS.GET_FOOD);
    assert.equal(plan.actionable, false);
    assert.equal(plan.nearbyTargets, 2);
    assert.match(plan.reason, /mature, safely approachable crop/);
});

test('planner requests wood when the wood reserve is low and reports confirmed tree targets', () => {
    const plan = planAdventure({
        spawned: true, health: 20, food: 20, foodCount: 8,
        woodCount: 2, nearbyWoodCount: 1
    });
    assert.equal(plan.goal, ADVENTURE_GOALS.GET_WOOD);
    assert.equal(plan.actionable, false);
    assert.equal(plan.nearbyTargets, 1);
    assert.match(plan.reason, /matching leaves and safe adjacent footing/);
});

test('planner observes when no urgent goal is needed', () => {
    const plan = planAdventure({ spawned: true, health: 20, food: 20, foodCount: 8, woodCount: 8 });
    assert.equal(plan.goal, ADVENTURE_GOALS.OBSERVE);
});

test('mode wrapper tracks goal changes and supports pause/resume', () => {
    const mode = createAdventureMode();
    const first = mode.plan({ spawned: true, health: 20, food: 20, foodCount: 8 });
    assert.equal(first.changed, true);
    const second = mode.plan({ spawned: true, health: 20, food: 20, foodCount: 8 });
    assert.equal(second.changed, false);
    mode.pause();
    assert.equal(mode.plan({ spawned: true }).actionable, false);
    mode.resume();
    assert.equal(mode.plan({ spawned: true, health: 20, food: 20, foodCount: 8 }).goal, ADVENTURE_GOALS.OBSERVE);
});

test('planner selects autonomous crafting after survival and resource reserves are satisfied', () => {
    const plan = planAdventure({
        spawned: true, health: 20, food: 20, foodCount: 8, woodCount: 8,
        craftingActionable: true, craftingReason: 'A wooden pickaxe can be crafted.'
    });
    assert.equal(plan.goal, ADVENTURE_GOALS.CRAFT);
    assert.equal(plan.actionable, true);
    assert.match(plan.reason, /wooden pickaxe/);
});

test('survival gathering takes priority over crafting', () => {
    const plan = planAdventure({
        spawned: true, health: 20, food: 20, foodCount: 8,
        woodCount: 1, nearbyWoodCount: 1, gatheringEnabled: true,
        craftingActionable: true
    });
    assert.equal(plan.goal, ADVENTURE_GOALS.GET_WOOD);
});


test('owner following outranks low reserve food when the owner is outside companion range', () => {
    const plan = planAdventure({
        spawned: true, health: 20, food: 20, foodCount: 0,
        followOwner: true, ownerDistance: 6.2, gatheringEnabled: true, nearbyFoodCount: 2
    });
    assert.equal(plan.goal, ADVENTURE_GOALS.FOLLOW_OWNER);
});

test('Adventure Mode follow goal has hysteresis and does not flicker near its range boundary', () => {
    const mode = createAdventureMode();
    const base = {
        spawned: true, health: 20, food: 20, foodCount: 0,
        followOwner: true, gatheringEnabled: true, nearbyFoodCount: 2
    };
    const first = mode.plan({ ...base, ownerDistance: 6.2 });
    const second = mode.plan({ ...base, ownerDistance: 5.2 });
    const third = mode.plan({ ...base, ownerDistance: 4.1 });
    assert.equal(first.goal, ADVENTURE_GOALS.FOLLOW_OWNER);
    assert.equal(second.goal, ADVENTURE_GOALS.FOLLOW_OWNER);
    assert.equal(third.goal, ADVENTURE_GOALS.FOLLOW_OWNER);
    assert.equal(second.changed, false);
    assert.equal(third.changed, false);
});

test('Adventure Mode releases follow only once the owner is close, then keeps the resource goal stable', () => {
    const mode = createAdventureMode();
    const base = { spawned: true, health: 20, food: 20, foodCount: 0, followOwner: true };
    mode.plan({ ...base, ownerDistance: 6.2 });
    const close = mode.plan({ ...base, ownerDistance: 3.2 });
    const stillClose = mode.plan({ ...base, ownerDistance: 5.2 });
    assert.equal(close.goal, ADVENTURE_GOALS.GET_FOOD);
    assert.equal(stillClose.goal, ADVENTURE_GOALS.GET_FOOD);
});

test('temporary owner visibility loss does not discard an active follow goal', () => {
    const mode = createAdventureMode();
    const base = { spawned: true, health: 20, food: 20, foodCount: 0, followOwner: true };
    mode.plan({ ...base, ownerDistance: 6.2 });
    const hidden = mode.plan({ ...base, ownerDistance: null });
    assert.equal(hidden.goal, ADVENTURE_GOALS.FOLLOW_OWNER);
    assert.equal(hidden.actionable, false);
});
