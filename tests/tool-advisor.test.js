'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { recommendEquipment } = require('../help/inventory');
const { recommendToolForBlock, recommendToolForTask } = require('../help/toolAdvisor');

const items = [
    { name: 'iron_pickaxe', count: 1, slot: 10 },
    { name: 'diamond_axe', count: 1, slot: 11 },
    { name: 'stone_shovel', count: 1, slot: 12 },
    { name: 'iron_hoe', count: 1, slot: 13 }
];

test('block advisor selects the correct tool family and best available tier', () => {
    const result = recommendToolForBlock('diamond_ore', items, recommendEquipment);
    assert.equal(result.tool, 'pickaxe');
    assert.equal(result.item, 'iron_pickaxe');
    assert.equal(recommendToolForBlock('oak_log', items, recommendEquipment).item, 'diamond_axe');
    assert.equal(recommendToolForBlock('sand', items, recommendEquipment).item, 'stone_shovel');
});

test('task advisor maps common resource tasks to tools', () => {
    assert.equal(recommendToolForTask('chop down a tree', items, recommendEquipment).tool, 'axe');
    assert.equal(recommendToolForTask('mine some iron ore', items, recommendEquipment).tool, 'pickaxe');
    assert.equal(recommendToolForTask('farm wheat', items, recommendEquipment).tool, 'hoe');
    assert.equal(recommendToolForTask('farm wheat', items, recommendEquipment).item, 'iron_hoe');
});

test('unknown blocks and tasks do not receive invented tool advice', () => {
    assert.equal(recommendToolForBlock('mystery_block', items, recommendEquipment).ok, false);
    assert.equal(recommendToolForTask('do something strange', items, recommendEquipment).ok, false);
});
