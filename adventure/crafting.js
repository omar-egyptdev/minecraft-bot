'use strict';

const { planCrafting, inspectCraftingApproval, executeCrafting } = require('../help/crafting');
const { createInventorySnapshot } = require('../help/inventory');
const { equipBestItem } = require('../help/equipment');

const TOOL_TIERS = Object.freeze([
    { material: 'iron', rank: 3 },
    { material: 'stone', rank: 2 },
    { material: 'wooden', rank: 1 }
]);
const TOOL_ROLES = Object.freeze(['pickaxe', 'axe', 'shovel']);
const LOG_NAMES = Object.freeze(['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log']);

function countNamed(items, name) {
    return (items || []).filter(item => item.name === name).reduce((sum, item) => sum + (Number(item.count) || 0), 0);
}

function toolRank(name) {
    if (!name) return 0;
    if (name.startsWith('netherite_')) return 6;
    if (name.startsWith('diamond_')) return 5;
    if (name.startsWith('iron_')) return 4;
    if (name.startsWith('stone_')) return 3;
    if (name.startsWith('golden_') || name.startsWith('gold_')) return 2;
    if (name.startsWith('wooden_')) return 1;
    return 0;
}

function findCurrentTool(items, role) {
    return (items || [])
        .filter(item => item.name && item.name.endsWith('_' + role))
        .sort((a, b) => toolRank(b.name) - toolRank(a.name))[0] || null;
}

function safeCraftPlan(bot, itemName, count = 1) {
    const plan = planCrafting(bot, itemName, count);
    if (!plan.ok) return { ok: false, plan, reason: plan.reason };
    const approval = inspectCraftingApproval(bot, itemName, count);
    if (!approval.ok) return { ok: false, plan, approval, reason: approval.reason };
    return { ok: true, plan, approval };
}

/**
 * Plans exactly one bounded crafting action from current inventory and nearby station state.
 * It reuses Help Mode's recipe inspection and ingredient safety checks; it does not mutate inventory.
 */
function planAdventureCrafting(bot) {
    const snapshot = createInventorySnapshot(bot);
    if (!snapshot.available) return { actionable: false, reason: 'Inventory is unavailable.' };
    const items = snapshot.items;

    // Turn gathered logs into a small starter supply of matching planks.
    const log = LOG_NAMES.map(name => ({ name, count: countNamed(items, name) }))
        .filter(entry => entry.count > 0)
        .sort((a, b) => b.count - a.count)[0];
    if (log) {
        const planks = log.name.replace('_log', '_planks');
        if (countNamed(items, planks) < 4) {
            const candidate = safeCraftPlan(bot, planks, 4);
            if (candidate.ok) return { actionable: true, action: 'craft', itemName: planks, count: 4, stage: 'planks', reason: 'Convert a small amount of gathered logs into matching planks.', plan: candidate.plan };
        }
    }

    const plankStack = items.find(item => /_planks$/.test(item.name) && item.count >= 2);
    if (plankStack && countNamed(items, 'stick') < 2) {
        const candidate = safeCraftPlan(bot, 'stick', 4);
        if (candidate.ok) return { actionable: true, action: 'craft', itemName: 'stick', count: 4, stage: 'sticks', reason: 'Prepare a small supply of sticks for basic tools.', plan: candidate.plan };
    }

    const hasTableItem = countNamed(items, 'crafting_table') > 0;
    const tableNearby = Boolean(require('../help/crafting').findNearbyCraftingTable(bot));
    if (!tableNearby && !hasTableItem && items.some(item => /_planks$/.test(item.name) && item.count >= 4)) {
        const candidate = safeCraftPlan(bot, 'crafting_table', 1);
        if (candidate.ok) return { actionable: true, action: 'craft', itemName: 'crafting_table', count: 1, stage: 'crafting_table', reason: 'Craft a crafting table from four available planks; place it nearby to unlock tool recipes.', plan: candidate.plan };
    }
    if (!tableNearby) {
        return { actionable: false, blocked: hasTableItem, reason: hasTableItem ? 'A crafting table is in inventory but must be placed before tool recipes can be used.' : 'A nearby crafting table is needed before tool progression can continue.' };
    }

    for (const role of TOOL_ROLES) {
        const current = findCurrentTool(items, role);
        const rank = toolRank(current?.name);
        for (const tier of TOOL_TIERS) {
            if (tier.rank <= rank) continue;
            const itemName = `${tier.material}_${role}`;
            const candidate = safeCraftPlan(bot, itemName, 1);
            if (!candidate.ok) continue;
            return {
                actionable: true, action: 'craft', itemName, count: 1, stage: 'tool',
                role, reason: `Craft a ${itemName.replace(/_/g, ' ')} as an available upgrade.`,
                plan: candidate.plan
            };
        }
    }

    return { actionable: false, reason: 'No safe tool upgrade is currently craftable from available materials.' };
}

async function executeAdventureCrafting(bot, action) {
    if (!action || action.action !== 'craft' || !action.itemName) {
        return { ok: false, verified: false, reason: 'No valid Adventure crafting action was supplied.' };
    }
    const result = await executeCrafting(bot, action.itemName, action.count || 1);
    if (!result.verified) return result;

    let equipment = null;
    if (action.stage === 'tool' && action.role) {
        equipment = await equipBestItem(bot, action.role);
    }
    return {
        ...result,
        stage: action.stage,
        equipment,
        reason: equipment
            ? `${result.reason} ${equipment.verified ? 'The new tool is equipped.' : 'The new tool was crafted; automatic equip was not verified.'}`
            : result.reason
    };
}

module.exports = {
    TOOL_TIERS,
    TOOL_ROLES,
    toolRank,
    findCurrentTool,
    planAdventureCrafting,
    executeAdventureCrafting
};
