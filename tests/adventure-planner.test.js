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

test('owner proximity is maintained after urgent survival needs', () => {
    const plan = planAdventure({
        spawned: true, health: 20, food: 18, foodCount: 8,
        followOwner: true, ownerDistance: 12
    });
    assert.equal(plan.goal, ADVENTURE_GOALS.FOLLOW_OWNER);
    assert.equal(plan.actionable, true);
});

test('planner observes when no urgent goal is needed', () => {
    const plan = planAdventure({ spawned: true, health: 20, food: 20, foodCount: 8 });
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
