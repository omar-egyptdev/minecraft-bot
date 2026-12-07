'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { planInventoryOrganization } = require('../help/organization');

test('organization plan groups items and identifies duplicates without changing inventory', () => {
    const result = planInventoryOrganization({
        available: true,
        itemStacks: 3,
        totalItems: 8,
        emptySlots: 30,
        items: [
            { name: 'cooked_beef', count: 3, slot: 10, category: 'food', isCommonFood: true },
            { name: 'cooked_beef', count: 2, slot: 36, category: 'food', isCommonFood: true },
            { name: 'diamond', count: 1, slot: 11, category: 'other', protected: true },
            { name: 'stone', count: 2, slot: 12, category: 'block' }
        ]
    });
    assert.equal(result.categories.food.length, 2);
    assert.equal(result.duplicateStacks[0].name, 'cooked_beef');
    assert.equal(result.foodOutsideHotbar[0].slot, 10);
    assert.equal(result.protectedItems[0].name, 'diamond');
    assert.equal(result.actionsTaken, false);
});

test('organization plan handles unavailable inventory', () => {
    assert.equal(planInventoryOrganization({ available: false }).available, false);
});
