'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { gatherAdventureResource } = require('../adventure/gathering');

class Vector {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
}

function makeBot({ blockName = 'oak_log', cropAge = 7, addDrop = true, withSeed = false } = {}) {
    const blocks = new Map();
    const key = p => [p.x, p.y, p.z].join(',');
    blocks.set('2,1,0', {
        name: blockName,
        diggable: true,
        metadata: cropAge,
        getProperties: () => ({ age: cropAge })
    });
    blocks.set('2,0,0', { name: 'farmland', diggable: true, boundingBox: 'block' });
    blocks.set('3,2,0', { name: 'oak_leaves', diggable: true, boundingBox: 'empty' });
    const slots = Array(46).fill(null);
    if (withSeed) slots[9] = { name: 'carrot', count: 2 };
    const bot = {
        entity: { position: new Vector(1.5, 1, 0.5) },
        inventory: { slots },
        quickBarSlot: 0,
        heldItem: null,
        blockAt(pos) { return blocks.get(key(pos)) || { name: 'air', boundingBox: 'empty' }; },
        async dig(block) {
            blocks.set('2,1,0', { name: 'air', boundingBox: 'empty' });
            if (addDrop) {
                const drop = blockName === 'oak_log' ? 'oak_log' :
                    blockName === 'carrots' ? 'carrot' : 'potato';
                slots[10] = slots[10]?.name === drop
                    ? { ...slots[10], count: slots[10].count + 1 }
                    : { name: drop, count: 1 };
            }
        },
        async equip(item) { this.heldItem = item; },
        async placeBlock(_farmland, face) {
            assert.equal(face.y, 1);
            blocks.set('2,1,0', { name: blockName, boundingBox: 'empty' });
        },
        setQuickBarSlot(slot) { this.quickBarSlot = slot; }
    };
    return bot;
}

const woodTarget = {
    kind: 'wood', block: 'oak_log',
    position: { x: 2, y: 1, z: 0 }
};

test('gathers one confirmed natural log and verifies its inventory drop', async () => {
    const bot = makeBot();
    const result = await gatherAdventureResource(bot, woodTarget, { dropTimeoutMs: 100 });
    assert.equal(result.ok, true);
    assert.equal(result.verified, true);
    assert.equal(result.drop, 'oak_log');
});

test('refuses to dig if the resource changed after scanning', async () => {
    const bot = makeBot({ blockName: 'stone' });
    let digCalls = 0;
    bot.dig = async () => { digCalls++; };
    const result = await gatherAdventureResource(bot, woodTarget);
    assert.equal(result.ok, false);
    assert.equal(digCalls, 0);
});

test('refuses resources outside interaction range', async () => {
    const bot = makeBot();
    bot.entity.position = new Vector(-20, 1, 0);
    const result = await gatherAdventureResource(bot, woodTarget);
    assert.equal(result.ok, false);
    assert.match(result.reason, /outside/);
});

test('refuses immature crops', async () => {
    const bot = makeBot({ blockName: 'carrots', cropAge: 2 });
    let digCalls = 0;
    bot.dig = async () => { digCalls++; };
    const result = await gatherAdventureResource(bot, {
        kind: 'food', block: 'carrots', position: { x: 2, y: 1, z: 0 }
    });
    assert.equal(result.ok, false);
    assert.equal(digCalls, 0);
});

test('harvests a mature crop, verifies the drop, and replants on verified farmland', async () => {
    const bot = makeBot({ blockName: 'carrots', withSeed: true });
    const result = await gatherAdventureResource(bot, {
        kind: 'food', block: 'carrots', position: { x: 2, y: 1, z: 0 }
    }, { dropTimeoutMs: 100 });
    assert.equal(result.ok, true);
    assert.equal(result.verified, true);
    assert.equal(result.replant.attempted, true);
    assert.equal(result.replant.verified, true);
});

test('refuses to harvest crops when a verified replant item is unavailable', async () => {
    const bot = makeBot({ blockName: 'carrots', withSeed: false });
    let digCalls = 0;
    bot.dig = async () => { digCalls++; };
    const result = await gatherAdventureResource(bot, {
        kind: 'food', block: 'carrots', position: { x: 2, y: 1, z: 0 }
    });
    assert.equal(result.ok, false);
    assert.match(result.reason, /replant item/);
    assert.equal(digCalls, 0);
});

test('does not report success when the expected drop never enters inventory', async () => {
    const bot = makeBot({ addDrop: false });
    const result = await gatherAdventureResource(bot, woodTarget, { dropTimeoutMs: 100 });
    assert.equal(result.ok, true);
    assert.equal(result.verified, false);
});
