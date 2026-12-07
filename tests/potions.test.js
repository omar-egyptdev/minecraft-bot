'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { inspectPotionEffects, inspectPotionForUse, useApprovedPotion } = require('../help/potions');

test('reads modern component-style potion identifiers without using the potion', () => {
    const result = inspectPotionEffects({
        name: 'potion',
        potionData: { 'minecraft:potion_contents': { potion: 'minecraft:strong_healing' } }
    });
    assert.equal(result.available, true);
    assert.equal(result.potion, 'strong_healing');
    assert.equal(result.safeToUse, false);
});

test('reads legacy NBT custom effects and preserves unknown identifiers', () => {
    const result = inspectPotionEffects({
        name: 'splash_potion',
        nbt: { type: 'compound', value: {
            CustomPotionEffects: { type: 'list', value: [
                { type: 'compound', value: {
                    Id: { type: 'string', value: 'minecraft:speed' },
                    Amplifier: { type: 'byte', value: 1 },
                    Duration: { type: 'int', value: 1200 }
                } }
            ] }
        } }
    });
    assert.equal(result.available, true);
    assert.deepEqual(result.effects, [{ id: 'speed', amplifier: 1, duration: 1200 }]);
    assert.equal(result.safeToUse, false);
});

test('unknown or missing potion metadata fails closed', () => {
    const result = inspectPotionEffects({ name: 'potion', nbt: null });
    assert.equal(result.available, false);
    assert.equal(result.confidence, 'unknown');
    assert.equal(result.safeToUse, false);
});

test('non-potion items are rejected', () => {
    assert.equal(inspectPotionEffects({ name: 'diamond' }).available, false);
});

test('potion use allows only recognized drinkable beneficial potion identifiers', () => {
    const safe = inspectPotionForUse({
        name: 'potion',
        potionData: { potion: 'minecraft:healing' }
    });
    assert.equal(safe.allowed, true);
    assert.equal(safe.potion, 'healing');
    const splash = inspectPotionForUse({
        name: 'splash_potion',
        potionData: { potion: 'minecraft:healing' }
    });
    assert.equal(splash.allowed, false);
    const unknown = inspectPotionForUse({
        name: 'potion',
        potionData: { potion: 'minecraft:poison' }
    });
    assert.equal(unknown.allowed, false);
});

test('potion use refuses unrecognized custom effects even on an allowlisted base potion', () => {
    const result = inspectPotionForUse({
        name: 'potion',
        potionData: {
            potion: 'minecraft:healing',
            custom_potion_effects: [{ id: 2, amplifier: 1, duration: 1200 }]
        }
    });
    assert.equal(result.allowed, false);
    assert.match(result.reason, /unknown or non-allowlisted/);
});

test('approved potion consumption verifies the inventory decrease', async () => {
    const slots = Array(46).fill(null);
    slots[12] = { name: 'potion', type:  potionType(), count: 1, nbt: { potion: 'minecraft:healing' } };
    const bot = {
        inventory: { slots },
        async equip(item, destination) { assert.equal(destination, 'hand'); bot.heldItem = item; },
        async consume() { slots[12] = null; bot.heldItem = null; },
        health: 15
    };
    const result = await useApprovedPotion(bot, 12, 'healing');
    assert.equal(result.ok, true);
    assert.equal(result.verified, true);
});

function potionType() { return  potionId(); }
function potionId() { return 373; }
