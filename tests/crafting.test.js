'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { planCrafting } = require('../help/crafting');

function fakeBot(options = {}) {
    const calls = [];
    return {
        inventory: {},
        registry: {
            itemsByName: { stick: { id: 1 }, diamond_pickaxe: { id: 2 } },
            blocksByName: { crafting_table: { id: 58 } }
        },
        findBlock(query) {
            calls.push(['findBlock', query]);
            return options.table ? { name: 'crafting_table', position: { x: 1, y: 64, z: 1 } } : null;
        },
        recipesFor(...args) {
            calls.push(['recipesFor', ...args]);
            return options.craftable ? [{ result: { count: 4 }, requiresTable: Boolean(options.table), ingredients: [{ id: 5 }] }] : [];
        },
        recipesAll(itemId, metadata, table) {
            calls.push(['recipesAll', itemId, metadata, table]);
            if (table === true) return options.hasTableRecipe ? [{ result: { count: 4 }, requiresTable: true }] : [];
            return options.inventoryRecipe ? [{ result: { count: 4 }, requiresTable: false }] : [];
        },
        calls
    };
}

test('crafting plan validates item and requested count', () => {
    assert.equal(planCrafting(fakeBot(), '', 1).ok, false);
    assert.match(planCrafting(fakeBot(), 'stick', 0).reason, /1 to 64/);
    assert.match(planCrafting(fakeBot(), 'not_real', 1).reason, /registry/);
});

test('crafting plan reports a craftable recipe without executing it', () => {
    const bot = fakeBot({ craftable: true, inventoryRecipe: true });
    const result = planCrafting(bot, 'stick', 8);
    assert.equal(result.ok, true);
    assert.equal(result.craftableRecipes, 1);
    assert.equal(result.recipes[0].outputCount, 4);
    assert.match(result.reason, /no items were crafted/i);
    assert.equal(bot.calls.some(call => call[0] === 'craft'), false);
});

test('crafting plan detects when a nearby table is required', () => {
    const bot = fakeBot({ table: false, craftable: false, inventoryRecipe: false, hasTableRecipe: true });
    const result = planCrafting(bot, 'diamond_pickaxe', 1);
    assert.equal(result.ok, false);
    assert.equal(result.requiresCraftingTable, true);
    assert.match(result.reason, /crafting table/i);
});

test('crafting plan reports missing ingredients when recipe exists', () => {
    const bot = fakeBot({ craftable: false, inventoryRecipe: true, hasTableRecipe: true });
    const result = planCrafting(bot, 'stick', 4);
    assert.equal(result.ok, false);
    assert.equal(result.availableRecipes, 1);
    assert.match(result.reason, /enough ingredients/i);
});
