'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createInventorySnapshot, recommendEquipment } = require('../help/inventory');
const { recommendToolForBlock } = require('../help/toolAdvisor');
const { createObstacleClearer, getFrontObstruction } = require('../obstacle-clearing');

const dependencies = { createInventorySnapshot, recommendEquipment, recommendToolForBlock };

class Vector {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
}

function makeBot({ blockName = 'stone', tools = ['iron_pickaxe'], digRemoves = true } = {}) {
    const blocks = new Map();
    const key = p => p.x + ',' + p.y + ',' + p.z;
    blocks.set('0,64,1', { name: blockName, diggable: true, boundingBox: 'block' });
    const slots = Array(46).fill(null);
    tools.forEach((name, index) => { slots[10 + index] = { name, count: 1 }; });
    return {
        entity: { position: new Vector(0.5, 64, 0.5), yaw: 0, isCollidedHorizontally: true },
        inventory: { slots },
        quickBarSlot: 0,
        heldItem: { name: 'diamond_sword', count: 1 },
        blockAt(pos) { return blocks.get(key(pos)) || { name: 'air', diggable: false, boundingBox: 'empty' }; },
        async equip(item) { this.heldItem = item; },
        setQuickBarSlot(slot) { this.quickBarSlot = slot; this.heldItem = slots[36 + slot] || null; },
        async dig() {
            if (digRemoves) blocks.set('0,64,1', { name: 'air', diggable: false, boundingBox: 'empty' });
        }
    };
}

test('detects a solid, diggable block directly in front of the bot', () => {
    const bot = makeBot();
    assert.equal(getFrontObstruction(bot).block.name, 'stone');
    bot.entity.yaw = Math.PI;
    assert.equal(getFrontObstruction(bot), null);
});

test('clears one obstruction with the best tool in inventory and restores the held item', async () => {
    const bot = makeBot({ tools: ['iron_pickaxe', 'diamond_pickaxe'] });
    const results = [];
    const clearer = createObstacleClearer({ ...dependencies, onResult: result => results.push(result), verifyTimeoutMs: 300 });
    assert.equal(clearer.handleMovementIntent(bot), true);
    assert.equal(clearer.isBusy(), true);
    for (let i = 0; i < 20 && clearer.isBusy(); i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(clearer.isBusy(), false);
    assert.equal(bot.heldItem.name, 'diamond_sword');
    assert.equal(results.length, 1);
    assert.equal(results[0].ok, true);
    assert.equal(results[0].tool, 'diamond_pickaxe');
});

test('does not break protected blocks or recognizable player-build materials', () => {
    for (const name of ['diamond_ore', 'oak_planks', 'stone_bricks', 'cobblestone', 'hay_block', 'glass', 'chest']) {
        assert.equal(createObstacleClearer(dependencies).handleMovementIntent(makeBot({ blockName: name })), false, name);
    }
});

test('does not mine an obstruction without a matching tool', () => {
    assert.equal(createObstacleClearer(dependencies).handleMovementIntent(makeBot({ tools: ['diamond_sword'] })), false);
});

test('rechecks the block and does not claim success if it remains', async () => {
    const bot = makeBot({ digRemoves: false });
    const results = [];
    const clearer = createObstacleClearer({ ...dependencies, onResult: result => results.push(result), verifyTimeoutMs: 250 });
    assert.equal(clearer.handleMovementIntent(bot), true);
    for (let i = 0; i < 30 && clearer.isBusy(); i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(clearer.isBusy(), false);
    assert.equal(results[0].ok, false);
});

test('cancels before digging when autonomous actions are disabled', async () => {
    const bot = makeBot();
    let enabled = true;
    let digCalls = 0;
    bot.dig = async () => { digCalls++; };
    const clearer = createObstacleClearer({ ...dependencies, canClear: () => enabled });
    assert.equal(clearer.handleMovementIntent(bot), true);
    enabled = false;
    for (let i = 0; i < 10 && clearer.isBusy(); i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(digCalls, 0);
    assert.equal(clearer.isBusy(), false);
});
