'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { assessSurvival } = require('../help/survival');

test('healthy hunger does not recommend food consumption', () => {
    const result = assessSurvival({ health: 20, food: 20 }, { items: [] });
    assert.equal(result.foodAction, 'none');
    assert.equal(result.hungerStatus, 'satisfied');
});

test('common food in the hotbar can be automatically selected by policy', () => {
    const result = assessSurvival(
        { health: 18, food: 6 },
        { items: [{ name: 'cooked_beef', count: 3, slot: 36, isCommonFood: true }] },
        { autoEatCommonFood: true }
    );
    assert.equal(result.foodAction, 'eat_common_food');
    assert.equal(result.requiresApproval, false);
    assert.equal(result.selectedFood.name, 'cooked_beef');
});

test('food in main inventory is not treated as immediately usable', () => {
    const result = assessSurvival(
        { health: 18, food: 5 },
        { items: [{ name: 'cooked_beef', count: 3, slot: 10, isCommonFood: true }] }
    );
    assert.equal(result.foodAction, 'move_food_to_hotbar');
    assert.equal(result.requiresApproval, true);
});

test('rare golden apples are never included in common-food automation', () => {
    const result = assessSurvival(
        { health: 5, food: 5 },
        { items: [{ name: 'golden_apple', count: 1, slot: 36, isCommonFood: false }] }
    );
    assert.equal(result.foodAction, 'find_food');
    assert.equal(result.rareHealingRecommendation.name, 'golden_apple');
    assert.equal(result.rareHealingRecommendation.requiresApproval, true);
});

test('missing telemetry produces an unavailable assessment', () => {
    assert.equal(assessSurvival({}, { items: [] }).available, false);
});
