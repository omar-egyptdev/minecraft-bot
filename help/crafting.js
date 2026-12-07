'use strict';

function findItemDefinition(bot, itemName) {
    const name = String(itemName || '').trim().toLowerCase();
    if (!name) return null;
    return bot?.registry?.itemsByName?.[name] ||
        bot?.mcData?.itemsByName?.[name] ||
        bot?.minecraftData?.itemsByName?.[name] ||
        null;
}

function findNearbyCraftingTable(bot, maxDistance = 4) {
    const blockDefinition = bot?.registry?.blocksByName?.crafting_table ||
        bot?.mcData?.blocksByName?.crafting_table ||
        bot?.minecraftData?.blocksByName?.crafting_table;
    if (!blockDefinition || !Number.isInteger(blockDefinition.id) || typeof bot?.findBlock !== 'function') {
        return null;
    }
    try {
        return bot.findBlock({ matching: blockDefinition.id, maxDistance });
    } catch {
        return null;
    }
}

function summarizeRecipe(recipe) {
    return {
        outputCount: Number.isFinite(recipe?.result?.count) ? recipe.result.count : null,
        requiresTable: typeof recipe?.requiresTable === 'boolean' ? recipe.requiresTable : null,
        ingredientSlots: Array.isArray(recipe?.ingredients) ? recipe.ingredients.length : null
    };
}

function planCrafting(bot, itemName, requestedCount = 1) {
    const name = String(itemName || '').trim().toLowerCase();
    const count = Number(requestedCount);
    if (!name) return { ok: false, reason: 'Specify an item name.' };
    if (!Number.isInteger(count) || count < 1 || count > 64) {
        return { ok: false, reason: 'Requested count must be an integer from 1 to 64.' };
    }
    if (!bot || !bot.inventory || typeof bot.recipesFor !== 'function') {
        return { ok: false, reason: 'Crafting APIs or inventory are unavailable.' };
    }

    const item = findItemDefinition(bot, name);
    if (!item || !Number.isInteger(item.id)) {
        return { ok: false, reason: 'That item is not present in the active Minecraft registry.' };
    }

    const table = findNearbyCraftingTable(bot);
    let craftableRecipes = [];
    let inventoryRecipes = [];
    let allRecipes = [];
    try {
        craftableRecipes = bot.recipesFor(item.id, null, count, table || null) || [];
        if (typeof bot.recipesAll === 'function') {
            inventoryRecipes = bot.recipesAll(item.id, null, null) || [];
            allRecipes = bot.recipesAll(item.id, null, true) || [];
        } else {
            allRecipes = craftableRecipes;
        }
    } catch (error) {
        return { ok: false, itemName: name, reason: 'Recipe lookup failed: ' + error.message };
    }

    const requiresTable = inventoryRecipes.length === 0 && allRecipes.length > 0;
    if (!craftableRecipes.length) {
        return {
            ok: false,
            itemName: name,
            itemId: item.id,
            requestedCount: count,
            craftingTableNearby: Boolean(table),
            requiresCraftingTable: requiresTable,
            availableRecipes: allRecipes.length,
            craftableRecipes: 0,
            reason: requiresTable && !table
                ? 'A nearby crafting table is required.'
                : (allRecipes.length ? 'A recipe exists, but the current inventory may not contain enough ingredients.' : 'No recipe is available for this item.')
        };
    }

    return {
        ok: true,
        itemName: name,
        itemId: item.id,
        requestedCount: count,
        craftingTableNearby: Boolean(table),
        requiresCraftingTable: requiresTable,
        availableRecipes: allRecipes.length || craftableRecipes.length,
        craftableRecipes: craftableRecipes.length,
        recipes: craftableRecipes.slice(0, 5).map(summarizeRecipe),
        reason: 'At least one recipe is currently craftable. This is a plan only; no items were crafted.'
    };
}

module.exports = { planCrafting, findItemDefinition, findNearbyCraftingTable, summarizeRecipe };
