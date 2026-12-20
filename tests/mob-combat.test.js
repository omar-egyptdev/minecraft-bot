'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { hasUsableFood, selectMobTarget } = require('../mob-combat');

function mob(name, x, type = 'mob') {
    return { name, type, position: { x, y: 64, z: 0 } };
}
const origin = { x: 0, y: 64, z: 0 };

test('prioritizes nearby hostile defense over food hunting', () => {
    const zombie = mob('zombie', 4);
    const cow = mob('cow', 2);
    const result = selectMobTarget([cow, zombie], origin, {
        health: 18, food: 4, canHunt: true, allowHunting: true, defenseRange: 7
    });
    assert.equal(result.kind, 'defense');
    assert.equal(result.entity, zombie);
});

test('ignores players, pets, villagers, and unknown entity names', () => {
    const entities = [
        mob('player', 1, 'player'),
        mob('wolf', 2),
        mob('villager', 3),
        mob('unknown_modded_mob', 4)
    ];
    assert.equal(selectMobTarget(entities, origin, { health: 20, defenseRange: 8 }), null);
});

test('marks creepers as explosive so runtime can retreat instead of melee', () => {
    const result = selectMobTarget([mob('creeper', 3)], origin, { health: 20, defenseRange: 7 });
    assert.equal(result.kind, 'defense');
    assert.equal(result.explosive, true);
});

test('chooses retreat rather than combat when health is critical', () => {
    const result = selectMobTarget([mob('skeleton', 3)], origin, {
        health: 6, minimumCombatHealth: 9, defenseRange: 7
    });
    assert.equal(result.kind, 'retreat');
});

test('hunts passive food animals only when explicitly enabled and hungry', () => {
    const pig = mob('pig', 5);
    const result = selectMobTarget([pig], origin, {
        health: 18, food: 5, canHunt: true, allowHunting: true, huntRange: 12
    });
    assert.equal(result.kind, 'hunt');
    assert.equal(result.entity, pig);
    assert.equal(selectMobTarget([pig], origin, {
        health: 18, food: 18, canHunt: true, allowHunting: true
    }), null);
});

test('does not hunt while owner-directed Help work is queued', () => {
    assert.equal(selectMobTarget([mob('cow', 3)], origin, {
        health: 20, food: 4, canHunt: true, allowHunting: true, hasQueuedOwnerWork: true
    }), null);
});

test('detects usable food in any inventory slot, not just the hotbar', () => {
    assert.equal(hasUsableFood([null, { name: 'cooked_beef', count: 2 }]), true);
    assert.equal(hasUsableFood([null, { name: 'rotten_flesh', count: 3 }]), false);
    assert.equal(hasUsableFood([]), false);
});
