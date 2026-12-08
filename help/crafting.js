'use strict';

const { classifyItem } = require('./inventory');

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



const PROTECTED_INGREDIENTS = new Set([
    'diamond', 'diamond_block', 'emerald', 'emerald_block',
    'enchanted_golden_apple', 'elytra', 'golden_apple',
    'nether_star', 'netherite_ingot', 'netherite_block',
    'netherite_scrap', 'totem_of_undying', 'beacon',
    'shulker_shell', 'heart_of_the_sea', 'nautilus_shell',
    'dragon_egg', 'echo_shard', 'disc_fragment_5'
]);

function listInventoryItems(bot) {
    if (typeof bot?.inventory?.items === 'function') {
        try { return bot.inventory.items() || []; } catch {}
    }
    return Array.isArray(bot?.inventory?.slots)
        ? bot.inventory.slots.map((item, slot) => item ? { ...item, slot } : null).filter(Boolean)
        : [];
}

function countItem(bot, itemId) {
    return listInventoryItems(bot).reduce((total, item) => {
        const id = Number.isInteger(item.type) ? item.type : item.id;
        return total + (id === itemId ? (Number(item.count) || 0) : 0);
    }, 0);
}

function itemNameForId(bot, itemId) {
    const registry = bot?.registry || bot?.mcData || bot?.minecraftData || {};
    const direct = registry.items?.[itemId];
    if (direct && typeof direct.name === 'string') return direct.name;
    const values = Object.values(registry.itemsByName || {});
    return values.find(item => item && item.id === itemId)?.name || null;
}

function inspectRecipeInputs(bot, recipe) {
    if (!Array.isArray(recipe?.delta)) {
        return { safe: false, reason: 'Recipe input metadata is unavailable; crafting is blocked by the safety check.' };
    }
    const consumed = recipe.delta.filter(entry => Number(entry?.count) < 0);
    if (!consumed.length || consumed.some(entry => !Number.isInteger(entry.id))) {
        return { safe: false, reason: 'Recipe does not expose a verifiable ingredient list; crafting is blocked.' };
    }

    const ingredients = consumed.map(entry => ({
        id: entry.id,
        name: itemNameForId(bot, entry.id),
        count: Math.abs(Number(entry.count))
    }));
    const unknown = ingredients.filter(entry => !entry.name);
    if (unknown.length) {
        return { safe: false, reason: 'One or more recipe ingredients could not be identified; crafting is blocked.', ingredients };
    }

    const protectedItems = ingredients.filter(entry => PROTECTED_INGREDIENTS.has(entry.name) || classifyItem({ name: entry.name }).isProtected);
    if (protectedItems.length) {
        return {
            safe: false,
            requiresApproval: true,
            reason: 'This recipe consumes protected or rare ingredients. A separate explicit approval workflow is required; crafting was not started.',
            protectedItems,
            ingredients
        };
    }
    return { safe: true, ingredients };
}

function inspectCraftingApproval(bot, itemName, requestedCount = 1) {
    const plan = planCrafting(bot, itemName, requestedCount);
    if (!plan.ok) return { ok: false, requiresApproval: false, reason: plan.reason };
    const item = findItemDefinition(bot, itemName);
    const table = findNearbyCraftingTable(bot);
    let recipes = [];
    try { recipes = bot.recipesFor(item.id, null, requestedCount, table || null) || []; }
    catch (error) { return { ok: false, requiresApproval: false, reason: 'Recipe refresh failed: ' + error.message }; }
    let approval = null;
    for (const recipe of recipes) {
        const inspection = inspectRecipeInputs(bot, recipe);
        if (inspection.safe) return { ok: true, requiresApproval: false, plan, ingredients: inspection.ingredients };
        if (inspection.requiresApproval) approval = inspection;
        else return { ok: false, requiresApproval: false, reason: inspection.reason };
    }
    return approval
        ? { ok: false, requiresApproval: true, plan, protectedItems: approval.protectedItems, ingredients: approval.ingredients, reason: approval.reason }
        : { ok: false, requiresApproval: false, reason: 'No recipe passed ingredient safety checks.' };
}

async function executeCrafting(bot, itemName, requestedCount = 1, options = {}) {
    if (!bot || !bot.inventory || typeof bot.craft !== 'function') {
        return { ok: false, verified: false, reason: 'Crafting execution APIs are unavailable.' };
    }

    const plan = planCrafting(bot, itemName, requestedCount);
    if (!plan.ok) return { ok: false, verified: false, plan, reason: plan.reason };

    const item = findItemDefinition(bot, itemName);
    const table = findNearbyCraftingTable(bot);
    let recipes;
    try {
        recipes = bot.recipesFor(item.id, null, requestedCount, table || null) || [];
    } catch (error) {
        return { ok: false, verified: false, reason: 'Recipe refresh failed: ' + error.message };
    }

    let selectedRecipe = null;
    let selectedInputs = null;
    let approvalRequired = null;
    for (const recipe of recipes) {
        const inspection = inspectRecipeInputs(bot, recipe);
        if (inspection.safe || (inspection.requiresApproval && options.allowProtectedIngredients === true)) {
            selectedRecipe = recipe;
            selectedInputs = inspection;
            break;
        }
        if (inspection.requiresApproval) approvalRequired = inspection;
    }
    if (!selectedRecipe) {
        const blocked = approvalRequired || inspectRecipeInputs(bot, recipes[0]);
        return {
            ok: false,
            verified: false,
            requiresApproval: Boolean(blocked?.requiresApproval),
            reason: blocked?.reason || 'No recipe passed the ingredient safety check.',
            protectedItems: blocked?.protectedItems || []
        };
    }

    const outputPerCraft = Number.isInteger(selectedRecipe.result?.count) && selectedRecipe.result.count > 0
        ? selectedRecipe.result.count
        : 1;
    const craftApplications = Math.ceil(requestedCount / outputPerCraft);
    if (!Number.isInteger(craftApplications) || craftApplications < 1 || craftApplications > 64) {
        return { ok: false, verified: false, reason: 'Calculated craft count is outside the safe limit.' };
    }

    const beforeCount = countItem(bot, item.id);
    try {
        await bot.craft(selectedRecipe, craftApplications, table || null);
    } catch (error) {
        return { ok: false, verified: false, reason: 'Crafting failed: ' + error.message };
    }
    const afterCount = countItem(bot, item.id);
    const produced = afterCount - beforeCount;
    const requiredOutput = outputPerCraft * craftApplications;
    const verified = produced >= requiredOutput;
    return {
        ok: verified,
        verified,
        itemName: String(itemName).toLowerCase(),
        requestedCount,
        produced,
        expectedMinimum: requiredOutput,
        craftApplications,
        ingredients: selectedInputs.ingredients,
        protectedItemsUsed: selectedInputs.protectedItems || [],
        reason: verified
            ? 'Crafting completed and the resulting inventory increase was verified.'
            : 'Craft call completed, but the expected inventory increase could not be verified.'
    };
}

function isExplicitCraftRequest(message, itemName = null) {
    const content = String(message || '').trim();
    if (/^(?:what|which|why|when|where|how)\b/i.test(content)) return false;
    if (/\b(?:don't|do not|dont|never)\s+(?:craft|make)\b/i.test(content)) return false;
    if (!/\b(?:craft|make)\b/i.test(content)) return false;
    if (itemName) {
        const requested = String(itemName).trim().toLowerCase().replace(/^minecraft:/, '').replace(/_/g, ' ');
        if (!requested || !content.toLowerCase().includes(requested)) return false;
    }
    return true;
}

module.exports = { planCrafting, findItemDefinition, findNearbyCraftingTable, summarizeRecipe, inspectRecipeInputs, inspectCraftingApproval, executeCrafting, isExplicitCraftRequest };
