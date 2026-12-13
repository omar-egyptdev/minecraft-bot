'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createObstacleClearer, getFrontObstruction } = require('../obstacle-clearing');

const dependencies = {
    createInventorySnapshot: bot => ({
        available: true,
        items: bot.inventory.slots.map((item, slot) => item ? { ...item, slot } : null).filter(Boolean)
    }),
    recommendEquipment: items => Object.fromEntries(['pickaxe', 'axe', 'shovel', 'hoe'].map(role => {
        const item = items.filter(entry => entry.name.endsWith('_' + role)).sort((a, b) => b.name.localeCompare(a.name))[0];
        return [role, item ? { name: item.name, slot: item.slot } : null];
    })),
    recommendToolForBlock: (name, items, recommend) => {
        const role = /stone|ore|cobblestone/.test(name) ? 'pickaxe'
            : /dirt|sand/.test(name) ? 'shovel'
            : /log|planks/.test(name) ? 'axe' : null;
        const tool = role && recommend(items)[role];
        return tool ? { ok: true, item: tool.name, ...tool } : { ok: false };
    }
};

class Vector {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
}

function makeBot({ blockName = 'stone', tool = 'iron_pickaxe', digRemoves = true } = {}) {
    const blocks = new Map();
    const key = p => p.x + ',' + p.y + ',' + p.z;
    blocks.set('0,64,1', { name: blockName, diggable: true, boundingBox: 'block' });
    const slots = Array(46).fill(null);
    slots[10] = { name: tool, count: 1 };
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

test('clears one obstruction with the recommended tool and restores the held item', async () => {
    const bot = makeBot();
    const results = [];
    const clearer = createObstacleClearer({ ...dependencies, onResult: result => results.push(result), verifyTimeoutMs: 300 });
    assert.equal(clearer.handleMovementIntent(bot), true);
    assert.equal(clearer.isBusy(), true);
    for (let i = 0; i < 20 && clearer.isBusy(); i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(clearer.isBusy(), false);
    assert.equal(bot.heldItem.name, 'diamond_sword');
    assert.equal(results.length, 1);
    assert.equal(results[0].ok, true);
    assert.equal(results[0].tool, 'iron_pickaxe');
});

test('does not break protected or unsupported blocks', () => {
    assert.equal(createObstacleClearer(dependencies).handleMovementIntent(makeBot({ blockName: 'diamond_ore' })), false);
    assert.equal(createObstacleClearer(dependencies).handleMovementIntent(makeBot({ blockName: 'oak_planks' })), false);
    assert.equal(createObstacleClearer(dependencies).handleMovementIntent(makeBot({ blockName: 'stone_bricks' })), false);
    assert.equal(createObstacleClearer(dependencies).handleMovementIntent(makeBot({ blockName: 'mystery_block' })), false);
});

test('does not mine an obstruction without a matching tool', () => {
    assert.equal(createObstacleClearer(dependencies).handleMovementIntent(makeBot({ tool: 'diamond_sword' })), false);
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
