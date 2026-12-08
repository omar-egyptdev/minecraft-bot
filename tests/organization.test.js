'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { planInventoryOrganization, moveCommonFoodToHotbar, isExplicitFoodOrganizationRequest } = require('../help/organization');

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


test('owner-requested food organization moves one ordinary stack into an empty hotbar slot', async () => {
    const slots = Array(46).fill(null);
    slots[12] = { name: 'cooked_beef', type: 364, count: 5 };
    const bot = {
        inventory: { slots },
        async moveSlotItem(source, destination) {
            assert.equal(source, 12);
            assert.equal(destination, 36);
            slots[destination] = slots[source];
            slots[source] = null;
        }
    };
    const result = await moveCommonFoodToHotbar(bot);
    assert.equal(result.ok, true);
    assert.equal(result.verified, true);
    assert.equal(slots[12], null);
    assert.equal(slots[36].name, 'cooked_beef');
    assert.equal(result.count, 5);
});

test('food organization refuses to swap into a full hotbar or move protected food', async () => {
    const fullSlots = Array(46).fill({ name: 'stone', type: 1, count: 1 });
    fullSlots[12] = { name: 'bread', type: 297, count: 2 };
    let called = false;
    const full = await moveCommonFoodToHotbar({
        inventory: { slots: fullSlots },
        async moveSlotItem() { called = true; }
    });
    assert.equal(full.ok, false);
    assert.match(full.reason, /no empty slot/i);
    assert.equal(called, false);

    const protectedSlots = Array(46).fill(null);
    protectedSlots[12] = { name: 'golden_apple', type: 322, count: 1 };
    const protectedResult = await moveCommonFoodToHotbar({
        inventory: { slots: protectedSlots },
        async moveSlotItem() { called = true; }
    });
    assert.equal(protectedResult.ok, false);
    assert.equal(called, false);
});

test('food organization requires explicit positive owner intent', () => {
    assert.equal(isExplicitFoodOrganizationRequest('move food to the hotbar'), true);
    assert.equal(isExplicitFoodOrganizationRequest('put my food in the hotbar'), true);
    assert.equal(isExplicitFoodOrganizationRequest("don't move food to the hotbar"), false);
    assert.equal(isExplicitFoodOrganizationRequest('show me my food'), false);
});


test('food organization moves exactly one common stack into an empty hotbar slot and verifies it', async () => {
    const slots = Array(46).fill(null);
    slots[10] = { type: 297, name: 'bread', count: 3 };
    const bot = {
        inventory: { slots },
        async moveSlotItem(source, destination) {
            slots[destination] = slots[source];
            slots[source] = null;
        }
    };
    const result = await moveCommonFoodToHotbar(bot);
    assert.equal(result.ok, true);
    assert.equal(result.verified, true);
    assert.equal(result.sourceSlot, 10);
    assert.equal(result.destinationSlot, 36);
    assert.equal(slots[10], null);
    assert.equal(slots[36].name, 'bread');
});

test('food organization never swaps occupied hotbar slots or moves protected food', async () => {
    const fullSlots = Array(46).fill(null);
    fullSlots[10] = { type: 297, name: 'bread', count: 3 };
    for (let slot = 36; slot <= 44; slot++) fullSlots[slot] = { name: 'stone', count: 1 };
    const fullBot = { inventory: { slots: fullSlots }, moveSlotItem: async () => { throw new Error('must not run'); } };
    const fullResult = await moveCommonFoodToHotbar(fullBot);
    assert.equal(fullResult.ok, false);
    assert.match(fullResult.reason, /no empty slot/i);

    const rareSlots = Array(46).fill(null);
    rareSlots[10] = { type: 322, name: 'golden_apple', count: 1 };
    const rareBot = { inventory: { slots: rareSlots }, moveSlotItem: async () => { throw new Error('must not run'); } };
    const rareResult = await moveCommonFoodToHotbar(rareBot);
    assert.equal(rareResult.ok, false);
    assert.match(rareResult.reason, /ordinary food stack/i);
});

test('inventory sorting orders ordinary stacks while leaving protected items untouched', async () => {
    const { sortInventorySafely, planInventorySorting } = require('../help/organization');
    const slots = Array(46).fill(null);
    slots[9] = { name: 'diamond', count: 1, type: 264 };
    slots[10] = { name: 'stone', count: 8, type: 1 };
    slots[11] = { name: 'apple', count: 3, type: 260 };
    const bot = {
        inventory: { slots },
        async moveSlotItem(from, to) {
            assert.equal(slots[to], null);
            slots[to] = slots[from];
            slots[from] = null;
        }
    };
    const plan = planInventorySorting(require('../help/inventory').createInventorySnapshot(bot));
    assert.equal(plan.sortable, true);
    const result = await sortInventorySafely(bot);
    assert.equal(result.ok, true);
    assert.equal(slots[10].name, 'apple');
    assert.equal(slots[11].name, 'stone');
    assert.equal(slots[9].name, 'diamond');
    assert.equal(result.protectedSlotsUnchanged, true);
});

test('inventory consolidation merges only matching ordinary stacks and preserves total count', async () => {
    const { consolidateInventoryStacks } = require('../help/organization');
    const slots = Array(46).fill(null);
    slots[9] = { name: 'apple', type: 260, metadata: 0, count: 1, stackSize: 64 };
    slots[10] = { name: 'stone', type: 1, metadata: 0, count: 60, stackSize: 64 };
    slots[11] = { name: 'stone', type: 1, metadata: 0, count: 10, stackSize: 64 };
    const bot = {
        inventory: { slots },
        async transfer(options) {
            assert.equal(options.sourceStart, 11);
            assert.equal(options.destStart, 9);
            assert.equal(options.destEnd, 11);
            assert.equal(options.count, 4);
            slots[10].count += 4;
            slots[11].count -= 4;
        }
    };
    const result = await consolidateInventoryStacks(bot);
    assert.equal(result.ok, true);
    assert.equal(result.merged, 4);
    assert.equal(slots[10].count, 64);
    assert.equal(slots[11].count, 6);
    assert.equal(slots[10].count + slots[11].count, 70);
});

test('sort command consolidates stacks even when their category order is already correct', async () => {
    const { sortInventorySafely } = require('../help/organization');
    const slots = Array(46).fill(null);
    slots[9] = { name: 'stone', type: 1, metadata: 0, count: 60, stackSize: 64 };
    slots[10] = { name: 'stone', type: 1, metadata: 0, count: 10, stackSize: 64 };
    const bot = {
        inventory: { slots },
        async transfer(options) {
            assert.equal(options.sourceStart, 10);
            assert.equal(options.destStart, 9);
            assert.equal(options.destEnd, 10);
            slots[9].count += options.count;
            slots[10].count -= options.count;
        }
    };
    const result = await sortInventorySafely(bot);
    assert.equal(result.ok, true);
    assert.equal(result.moved, 0);
    assert.equal(result.consolidation.merged, 4);
    assert.equal(slots[9].count, 64);
    assert.equal(slots[10].count, 6);
});

test('inventory sorting refuses to mutate a full inventory without an empty swap buffer', async () => {
    const { sortInventorySafely } = require('../help/organization');
    const slots = Array(46).fill(null);
    for (let slot = 9; slot <= 35; slot++) slots[slot] = { name: slot % 2 ? 'stone' : 'apple', count: 1 };
    const before = slots.slice(9, 36).map(item => item.name);
    const bot = { inventory: { slots }, async moveSlotItem() { throw new Error('should not move'); } };
    const result = await sortInventorySafely(bot);
    assert.equal(result.ok, false);
    assert.deepEqual(slots.slice(9, 36).map(item => item.name), before);
});

test('food organization requires explicit owner intent', () => {
    assert.equal(isExplicitFoodOrganizationRequest('please move food to the hotbar'), true);
    assert.equal(isExplicitFoodOrganizationRequest("don't move food to the hotbar"), false);
    assert.equal(isExplicitFoodOrganizationRequest('what food should I move to the hotbar?'), false);
});
