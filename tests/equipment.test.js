'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { equipBestItem } = require('../help/equipment');

function makeBot(options = {}) {
    const slots = Array(46).fill(null);
    slots[5] = { name: 'iron_helmet', count: 1, slot: 5 };
    slots[10] = { name: 'diamond_helmet', count: 1, slot: 10 };
    slots[36] = { name: 'diamond_sword', count: 1, slot: 36 };
    slots[37] = { name: 'iron_pickaxe', count: 1, slot: 37 };
    const bot = {
        entity: {},
        inventory: { slots },
        heldItem: null,
        getEquipmentDestSlot(destination) {
            return ({ head: 5, torso: 6, legs: 7, feet: 8, hand: 36 })[destination];
        },
        updateHeldItem() {},
        async equip(item, destination) {
            if (destination === 'head') {
                bot.inventory.slots[5] = item;
                bot.inventory.slots[item.slot] = null;
            } else if (destination === 'hand') {
                bot.heldItem = item;
                bot.heldItem.slot = 36;
                bot.inventory.slots[36] = item;
            }
            if (options.fail) throw new Error('mock equip failure');
        }
    };
    return bot;
}

test('equipment helper equips the strongest available item and verifies it', async () => {
    const bot = makeBot();
    const result = await equipBestItem(bot, 'head');
    assert.equal(result.ok, true);
    assert.equal(result.verified, true);
    assert.equal(result.item, 'diamond_helmet');
});

test('equipment helper equips a recommended non-combat tool into the hand', async () => {
    const bot = makeBot();
    const result = await equipBestItem(bot, 'pickaxe');
    assert.equal(result.ok, true);
    assert.equal(result.destination, 'hand');
    assert.equal(result.item, 'iron_pickaxe');
});

test('equipment helper rejects missing roles, items, and unavailable APIs', async () => {
    assert.equal((await equipBestItem(makeBot(), 'unknown')).ok, false);
    const bot = makeBot();
    bot.inventory.slots[10] = null;
    bot.inventory.slots[5] = null;
    assert.equal((await equipBestItem(bot, 'head')).ok, false);
    assert.equal((await equipBestItem({}, 'head')).ok, false);
});

test('equipment helper reports API errors without claiming success', async () => {
    const bot = makeBot({ fail: true });
    const result = await equipBestItem(bot, 'head');
    assert.equal(result.ok, false);
    assert.equal(result.verified, false);
    assert.match(result.reason, /mock equip failure/);
});

test('equipment intent validator distinguishes commands from questions and negations', () => {
    const { isExplicitEquipRequest } = require('../help/equipment');
    assert.equal(isExplicitEquipRequest('please equip my helmet'), true);
    assert.equal(isExplicitEquipRequest('can you put on the best helmet'), true);
    assert.equal(isExplicitEquipRequest('what would you equip?'), false);
    assert.equal(isExplicitEquipRequest("don't equip anything"), false);
});

test('Help Mode gear recommendations omit combat weapons', () => {
    const { recommendHelpEquipment } = require('../help/equipment');
    const result = recommendHelpEquipment([
        { name: 'diamond_helmet', count: 1, slot: 10 },
        { name: 'diamond_sword', count: 1, slot: 11 },
        { name: 'bow', count: 1, slot: 12 },
        { name: 'shield', count: 1, slot: 13 },
        { name: 'iron_pickaxe', count: 1, slot: 14 }
    ]);
    assert.equal(result.head.name, 'diamond_helmet');
    assert.equal(result.pickaxe.name, 'iron_pickaxe');
    assert.equal(Object.hasOwn(result, 'sword'), false);
    assert.equal(Object.hasOwn(result, 'bow'), false);
    assert.equal(Object.hasOwn(result, 'shield'), false);
});
