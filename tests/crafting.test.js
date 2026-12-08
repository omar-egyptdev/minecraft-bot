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


const { executeCrafting, isExplicitCraftRequest, inspectRecipeInputs } = require('../help/crafting');

function executableBot(options = {}) {
    const recipe = options.recipe || {
        result: { id: 1, count: 4 },
        requiresTable: false,
        delta: [{ id: 5, count: -2 }, { id: 1, count: 4 }]
    };
    const slots = Array(46).fill(null);
    if (options.ingredient) slots[9] = options.ingredient;
    if (options.protectedItem) slots[10] = options.protectedItem;
    let craftCalls = 0;
    const bot = {
        entity: {},
        inventory: { slots },
        registry: {
            itemsByName: {
                stick: { id: 1, name: 'stick' },
                oak_planks: { id: 5, name: 'oak_planks' },
                diamond: { id: 3, name: 'diamond' },
                diamond_pickaxe: { id: 2, name: 'diamond_pickaxe' }
            },
            items: {
                1: { id: 1, name: 'stick' },
                2: { id: 2, name: 'diamond_pickaxe' },
                3: { id: 3, name: 'diamond' },
                5: { id: 5, name: 'oak_planks' }
            },
            blocksByName: { crafting_table: { id: 58 } }
        },
        findBlock: () => null,
        recipesFor: () => options.noRecipe ? [] : [recipe],
        recipesAll: () => options.noRecipe ? [] : [recipe],
        async craft(selected, count) {
            craftCalls++;
            if (options.noOutput) return;
            const existing = bot.inventory.slots.find(item => item?.type === 1);
            if (existing) existing.count += selected.result.count * count;
            else bot.inventory.slots[11] = {
                type: 1, name: 'stick', count: selected.result.count * count
            };
        },
        get craftCalls() { return craftCalls; }
    };
    return bot;
}

test('craft execution uses a verified safe recipe and checks resulting inventory', async () => {
    const bot = executableBot({ ingredient: { type: 5, name: 'oak_planks', count: 2 } });
    const result = await executeCrafting(bot, 'stick', 3);
    assert.equal(result.ok, true);
    assert.equal(result.verified, true);
    assert.equal(result.produced, 4);
    assert.equal(result.craftApplications, 1);
    assert.equal(bot.craftCalls, 1);
});

test('craft execution refuses recipes that consume protected rare ingredients', async () => {
    const recipe = {
        result: { id: 2, count: 1 },
        delta: [{ id: 3, count: -3 }, { id: 2, count: 1 }]
    };
    const bot = executableBot({
        recipe,
        ingredient: { type: 5, name: 'oak_planks', count: 2 },
        protectedItem: { type: 3, name: 'diamond', count: 3 }
    });
    const result = await executeCrafting(bot, 'diamond_pickaxe', 1);
    assert.equal(result.ok, false);
    assert.equal(result.requiresApproval, true);
    assert.equal(bot.craftCalls, 0);
    assert.match(result.reason, /protected or rare ingredients/);
});

test('protected ingredients can be consumed only when the caller supplies approval context', async () => {
    const recipe = {
        result: { id: 1, count: 4 },
        delta: [{ id: 3, count: -1 }, { id: 1, count: 4 }]
    };
    const bot = executableBot({
        recipe,
        protectedItem: { type: 3, name: 'diamond', count: 1 }
    });
    const blocked = await executeCrafting(bot, 'stick', 1);
    assert.equal(blocked.requiresApproval, true);
    assert.equal(bot.craftCalls, 0);
    const approved = await executeCrafting(bot, 'stick', 1, { allowProtectedIngredients: true });
    assert.equal(approved.ok, true);
    assert.equal(approved.verified, true);
    assert.equal(approved.protectedItemsUsed[0].name, 'diamond');
    assert.equal(bot.craftCalls, 1);
});

test('craft approval preflight identifies protected ingredients without crafting', () => {
    const recipe = {
        result: { id: 1, count: 4 },
        delta: [{ id: 3, count: -1 }, { id: 1, count: 4 }]
    };
    const bot = executableBot({
        recipe,
        protectedItem: { type: 3, name: 'diamond', count: 1 }
    });
    const { inspectCraftingApproval } = require('../help/crafting');
    const result = inspectCraftingApproval(bot, 'stick', 1);
    assert.equal(result.ok, false);
    assert.equal(result.requiresApproval, true);
    assert.equal(result.protectedItems[0].name, 'diamond');
    assert.equal(bot.craftCalls, 0);
});

test('craft execution fails closed when recipe input metadata is missing or unknown', async () => {
    const missing = executableBot({ recipe: { result: { id: 1, count: 4 } } });
    const missingResult = await executeCrafting(missing, 'stick', 1);
    assert.equal(missingResult.ok, false);
    assert.equal(missing.craftCalls, 0);

    const unknown = executableBot({
        recipe: { result: { id: 1, count: 4 }, delta: [{ id: 999, count: -1 }, { id: 1, count: 4 }] }
    });
    const unknownResult = await executeCrafting(unknown, 'stick', 1);
    assert.equal(unknownResult.ok, false);
    assert.equal(unknown.craftCalls, 0);
});

test('craft execution does not report success unless inventory increase is verified', async () => {
    const bot = executableBot({
        ingredient: { type: 5, name: 'oak_planks', count: 2 },
        noOutput: true
    });
    const result = await executeCrafting(bot, 'stick', 1);
    assert.equal(result.ok, false);
    assert.equal(result.verified, false);
    assert.equal(bot.craftCalls, 1);
});

test('craft request validator requires an explicit request for the exact item', () => {
    assert.equal(isExplicitCraftRequest('please craft 4 sticks', 'sticks'), true);
    assert.equal(isExplicitCraftRequest('make oak planks', 'oak_planks'), true);
    assert.equal(isExplicitCraftRequest('how do I craft sticks?', 'sticks'), false);
    assert.equal(isExplicitCraftRequest('do not craft sticks', 'sticks'), false);
    assert.equal(isExplicitCraftRequest('craft a diamond pickaxe', 'stick'), false);
});

test('craft ingredient inspection also protects rare material variants', () => {
    const recipe = {
        result: { id: 2, count: 1 },
        delta: [{ id: 6, count: -1 }, { id: 2, count: 1 }]
    };
    const bot = executableBot({ recipe });
    bot.registry.items[6] = { id: 6, name: 'diamond_ore' };
    bot.registry.itemsByName.diamond_ore = { id: 6, name: 'diamond_ore' };
    const result = inspectRecipeInputs(bot, recipe);
    assert.equal(result.safe, false);
    assert.equal(result.requiresApproval, true);
    assert.equal(result.protectedItems[0].name, 'diamond_ore');
});
