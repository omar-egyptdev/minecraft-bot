'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { assessItemUse } = require('../help/itemAdvisor');

function snapshot(items) {
    return { available: true, items };
}

test('common hotbar food is eligible only under configured survival automation', () => {
    const item = { name: 'cooked_beef', count: 4, slot: 36 };
    const result = assessItemUse('cooked_beef', snapshot([item]), { autoEatCommonFood: true });
    assert.equal(result.recommendation, 'eat_only_when_hungry');
    assert.equal(result.autoUseEligible, true);
    assert.equal(result.actionsTaken, false);
});

test('food outside the hotbar is never moved by the item advisor', () => {
    const result = assessItemUse('bread', snapshot([{ name: 'bread', count: 2, slot: 10 }]), { autoEatCommonFood: true });
    assert.equal(result.autoUseEligible, false);
    assert.match(result.reason, /not in the hotbar/);
});

test('rare food and protected valuables require owner approval', () => {
    const apple = assessItemUse('golden_apple', snapshot([{ name: 'golden_apple', count: 1, slot: 36 }]));
    const diamond = assessItemUse('diamond', snapshot([{ name: 'diamond', count: 3, slot: 10 }]));
    assert.equal(apple.requiresApproval, true);
    assert.equal(diamond.requiresApproval, true);
    assert.equal(apple.recommendation, 'owner_approval_required');
});

test('potions are not used when effects cannot be determined', () => {
    const result = assessItemUse('potion', snapshot([{ name: 'potion', count: 1, slot: 36 }]));
    assert.equal(result.recommendation, 'inspect_effect_before_use');
    assert.equal(result.requiresApproval, true);
    assert.equal(result.actionsTaken, false);
});

test('potion advice reports extracted effect metadata but never marks it safe to use', () => {
    const result = assessItemUse('potion', snapshot([{
        name: 'potion',
        count: 1,
        slot: 36,
        potionData: { potion: 'minecraft:healing' }
    }]));
    assert.equal(result.potionEffects.available, true);
    assert.equal(result.potionEffects.potion, 'healing');
    assert.equal(result.potionEffects.safeToUse, false);
    assert.equal(result.requiresApproval, true);
});

test('blocks, combat items, and dangerous world-changing items remain blocked', () => {
    const block = assessItemUse('stone', snapshot([{ name: 'stone', count: 32, slot: 10 }]));
    const sword = assessItemUse('iron_sword', snapshot([{ name: 'iron_sword', count: 1, slot: 36 }]));
    const lava = assessItemUse('lava_bucket', snapshot([{ name: 'lava_bucket', count: 1, slot: 36 }]));
    assert.equal(block.recommendation, 'place_only_in_approved_build');
    assert.equal(sword.recommendation, 'disabled_in_help_mode');
    assert.equal(lava.recommendation, 'do_not_use_in_help_mode');
});

test('equipment is directed to the explicit equip workflow', () => {
    const result = assessItemUse('diamond_helmet', snapshot([{ name: 'diamond_helmet', count: 1, slot: 5 }]));
    assert.equal(result.recommendation, 'equip_on_owner_request');
    assert.equal(result.equipRole, 'head');
});

test('unknown items are not activated and absent items are rejected', () => {
    const unknown = assessItemUse('mystery_item', snapshot([{ name: 'mystery_item', count: 1, slot: 10 }]));
    const absent = assessItemUse('diamond', snapshot([]));
    assert.equal(unknown.recommendation, 'manual_review');
    assert.equal(absent.ok, false);
});

test('rare combat weapons and projectiles remain disabled in Help Mode', () => {
    for (const name of ['diamond_sword', 'ender_pearl']) {
        const result = assessItemUse(name, snapshot([{ name, count: 1, slot: 36 }]));
        assert.equal(result.recommendation, 'disabled_in_help_mode');
        assert.equal(result.requiresApproval, true);
    }
});
