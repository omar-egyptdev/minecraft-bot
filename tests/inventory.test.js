'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    classifyItem,
    createInventorySnapshot,
    recommendEquipment
} = require('../help/inventory');

test('common food is distinguished from valuable golden apples', () => {
    assert.equal(classifyItem({ name: 'cooked_beef' }).isCommonFood, true);
    assert.equal(classifyItem({ name: 'golden_apple' }).isCommonFood, false);
    assert.equal(classifyItem({ name: 'golden_apple' }).isProtected, true);
    assert.equal(classifyItem({ name: 'golden_apple' }).category, 'food');
});

test('item classifier identifies equipment, potions, projectiles, and blocks', () => {
    assert.equal(classifyItem({ name: 'diamond_chestplate' }).category, 'armor');
    assert.equal(classifyItem({ name: 'iron_pickaxe' }).category, 'tool');
    assert.equal(classifyItem({ name: 'potion' }).category, 'potion');
    assert.equal(classifyItem({ name: 'ender_pearl' }).category, 'projectile');
    assert.equal(classifyItem({ name: 'stone' , blockId: 1 }).category, 'block');
});

test('equipment advisor selects the strongest available gear by material tier', () => {
    const result = recommendEquipment([
        { name: 'iron_sword', count: 1, slot: 10 },
        { name: 'diamond_sword', count: 1, slot: 11 },
        { name: 'iron_helmet', count: 1, slot: 12 },
        { name: 'diamond_helmet', count: 1, slot: 13 },
        { name: 'diamond_pickaxe', count: 1, slot: 14 }
    ]);
    assert.equal(result.sword.name, 'diamond_sword');
    assert.equal(result.head.name, 'diamond_helmet');
    assert.equal(result.head.slot, 13);
    assert.equal(result.pickaxe.name, 'diamond_pickaxe');
    assert.equal(result.feet, null);
});

test('inventory snapshot includes armor and storage but excludes crafting slots', () => {
    const slots = Array(46).fill(null);
    slots[1] = { name: 'crafting_table', count: 1 };
    slots[5] = { name: 'iron_helmet', count: 1, displayName: 'Iron Helmet' };
    slots[9] = { name: 'cooked_beef', count: 4 };
    slots[36] = { name: 'diamond_sword', count: 1 };
    const snapshot = createInventorySnapshot({ inventory: { slots } });
    assert.equal(snapshot.available, true);
    assert.equal(snapshot.itemStacks, 3);
    assert.equal(snapshot.totalItems, 6);
    assert.equal(snapshot.items.some(item => item.slot === 1), false);
    assert.equal(snapshot.categories.food, 4);
    assert.equal(snapshot.recommendations.sword.name, 'diamond_sword');
});

test('inventory snapshot preserves potion metadata only for potion items', () => {
    const slots = Array(46).fill(null);
    slots[9] = { name: 'potion', count: 1, nbt: { potion: 'minecraft:healing' } };
    slots[10] = { name: 'diamond', count: 1, nbt: { secret: 'not copied' } };
    const snapshot = createInventorySnapshot({ inventory: { slots } });
    assert.deepEqual(snapshot.items[0].potionData, {
        nbt: { potion: 'minecraft:healing' },
        components: null
    });
    assert.equal(Object.hasOwn(snapshot.items[1], 'potionData'), false);
});

test('missing inventory returns a safe unavailable snapshot', () => {
    assert.deepEqual(createInventorySnapshot({}), {
        available: false,
        itemStacks: 0,
        totalItems: 0,
        emptySlots: null,
        inventorySlots: 0,
        items: [],
        categories: {},
        recommendations: null
    });
});
