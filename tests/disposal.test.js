'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateDisposalRequest, disposeInventoryItem } = require('../help/disposal');

test('disposal blocks protected valuables, gear, potions, and invalid quantities', () => {
    assert.equal(validateDisposalRequest('diamond', 1).ok, false);
    assert.equal(validateDisposalRequest('diamond_pickaxe', 1).ok, false);
    assert.equal(validateDisposalRequest('potion', 1).ok, false);
    assert.equal(validateDisposalRequest('stone', 0).ok, false);
    assert.equal(validateDisposalRequest('stone', 1).ok, true);
});

test('disposal verifies exact inventory decrease', async () => {
    const slots = Array(46).fill(null);
    slots[9] = { name: 'stone', type: 1, count: 8 };
    const bot = {
        inventory: { slots },
        registry: { itemsByName: { stone: { id: 1 } } },
        async toss(id, metadata, count) { slots[9].count -= count; }
    };
    const result = await disposeInventoryItem(bot, { itemName: 'stone', count: 3 });
    assert.equal(result.ok, true);
    assert.equal(result.removed, 3);
    assert.equal(slots[9].count, 5);
});

test('disposal refuses NBT-bearing stacks without exact metadata support', async () => {
    const slots = Array(46).fill(null);
    slots[9] = { name: 'stone', type: 1, count: 2, nbt: { custom: true } };
    let tossed = false;
    const bot = {
        inventory: { slots },
        registry: { itemsByName: { stone: { id: 1 } } },
        async toss() { tossed = true; }
    };
    const result = await disposeInventoryItem(bot, { itemName: 'stone', count: 1 });
    assert.equal(result.ok, false);
    assert.match(result.reason, /NBT\/component-bearing/);
    assert.equal(tossed, false);
});

test('disposal refuses protected item before calling toss', async () => {
    let tossed = false;
    const bot = {
        inventory: { slots: Array(46).fill(null) },
        registry: { itemsByName: { diamond: { id: 264 } } },
        async toss() { tossed = true; }
    };
    const result = await disposeInventoryItem(bot, { itemName: 'diamond', count: 1 });
    assert.equal(result.ok, false);
    assert.equal(tossed, false);
});
