'use strict';

const { planCrafting, inspectCraftingApproval, executeCrafting, findNearbyCraftingTable } = require('../help/crafting');
const { createInventorySnapshot } = require('../help/inventory');
const { equipBestItem } = require('../help/equipment');

const TOOL_TIERS = Object.freeze([
    { material: 'diamond', rank: 5 },
    { material: 'iron', rank: 4 },
    { material: 'stone', rank: 3 },
    { material: 'wooden', rank: 1 }
]);
const TOOL_ROLES = Object.freeze(['pickaxe', 'axe', 'shovel']);
const LOG_NAMES = Object.freeze(['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log']);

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
    if (!approval.ok) {
        const diamondToolOnly = /^diamond_(?:pickaxe|axe|shovel)$/.test(String(itemName)) &&
            approval.requiresApproval === true && Array.isArray(approval.protectedItems) &&
            approval.protectedItems.length > 0 && approval.protectedItems.every(item => item.name === 'diamond');
        if (!diamondToolOnly) return { ok: false, plan, approval, reason: approval.reason };
        return { ok: true, plan, approval, allowProtectedIngredients: true, reason: 'Owner-authorized progression may spend diamonds only on a direct diamond tool upgrade.' };
    }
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
    const tableNearby = Boolean(findNearbyCraftingTable(bot));
    if (!tableNearby && !hasTableItem && items.some(item => /_planks$/.test(item.name) && item.count >= 4)) {
        const candidate = safeCraftPlan(bot, 'crafting_table', 1);
        if (candidate.ok) return { actionable: true, action: 'craft', itemName: 'crafting_table', count: 1, stage: 'crafting_table', reason: 'Craft a crafting table from four available planks; place it nearby to unlock tool recipes.', plan: candidate.plan };
    }
    if (!tableNearby) {
        if (hasTableItem) return { actionable: true, action: 'place_crafting_table', stage: 'place_crafting_table', reason: 'Place the crafted table at a nearby safe, empty position.' };
        return { actionable: false, blocked: false, reason: 'A nearby crafting table is needed before tool progression can continue.' };
    }

    const hasFurnaceItem = countNamed(items, 'furnace') > 0;
    const furnaceNearby = Boolean(findNearbyBlock(bot, 'furnace'));
    if (!furnaceNearby && !hasFurnaceItem && countNamed(items, 'cobblestone') >= 8) {
        const candidate = safeCraftPlan(bot, 'furnace', 1);
        if (candidate.ok) return { actionable: true, action: 'craft', itemName: 'furnace', count: 1, stage: 'furnace', reason: 'Craft a furnace from eight cobblestone for ore and food smelting.', plan: candidate.plan };
    }
    if (!furnaceNearby && hasFurnaceItem) {
        return { actionable: true, action: 'place_furnace', stage: 'place_furnace', reason: 'Place the crafted furnace on safe solid ground.' };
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
                role, allowProtectedIngredients: candidate.allowProtectedIngredients === true,
                reason: `Craft a ${itemName.replace(/_/g, ' ')} as an available upgrade.`,
                plan: candidate.plan
            };
        }
    }

    return { actionable: false, reason: 'No safe tool upgrade is currently craftable from available materials.' };
}


function findNearbyBlock(bot, name, maxDistance = 5) {
    const definition = bot?.registry?.blocksByName?.[name] || bot?.mcData?.blocksByName?.[name] || bot?.minecraftData?.blocksByName?.[name];
    if (!definition || !Number.isInteger(definition.id) || typeof bot?.findBlock !== 'function') return null;
    try { return bot.findBlock({ matching: definition.id, maxDistance }); } catch { return null; }
}

function isAirBlock(block) {
    return Boolean(block && ['air', 'cave_air', 'void_air'].includes(block.name));
}

function findCraftingTablePlacement(bot) {
    const position = bot?.entity?.position;
    if (!position || typeof position.offset !== 'function' || typeof bot?.blockAt !== 'function') return null;
    const baseY = Math.floor(position.y);
    const offsets = [
        [1, 0], [-1, 0], [0, 1], [0, -1],
        [1, 1], [1, -1], [-1, 1], [-1, -1],
        [2, 0], [-2, 0], [0, 2], [0, -2]
    ];
    for (const [dx, dz] of offsets) {
        const target = position.offset(dx, baseY - position.y, dz);
        const supportPosition = target.offset(0, -1, 0);
        let space, headSpace, support;
        try {
            space = bot.blockAt(target);
            headSpace = bot.blockAt(target.offset(0, 1, 0));
            support = bot.blockAt(supportPosition);
        } catch { continue; }
        if (!isAirBlock(space) || !isAirBlock(headSpace) ||
            !support || support.boundingBox !== 'block' ||
            /^(?:water|flowing_water|lava|flowing_lava)$/.test(support.name || '')) continue;
        const center = target.offset(0.5, 0, 0.5);
        if (typeof position.distanceTo === 'function' && position.distanceTo(center) > 4.5) continue;
        return { target, support };
    }
    return null;
}

async function placeAdventureBlock(bot, itemName) {
    if (!bot?.inventory?.slots || typeof bot.equip !== 'function' ||
        typeof bot.placeBlock !== 'function' || typeof bot.blockAt !== 'function') {
        return { ok: false, verified: false, reason: 'Block placement APIs are unavailable.' };
    }
    if (findNearbyBlock(bot, itemName)) {
        return { ok: true, verified: true, alreadyPlaced: true, reason: `${itemName} is already nearby.` };
    }
    const item = bot.inventory.slots.slice(5).map((entry, index) => entry ? { ...entry, slot: index + 5 } : null)
        .find(entry => entry && entry.name === itemName && entry.count > 0);
    if (!item) return { ok: false, verified: false, reason: `No ${itemName} is available in inventory.` };
    const spot = findCraftingTablePlacement(bot);
    if (!spot) return { ok: false, verified: false, reason: 'No safe empty placement spot with solid support was found nearby.' };

    const previous = bot.heldItem || null;
    try {
        await bot.equip(item, 'hand');
        if (typeof bot.lookAt === 'function') {
            await bot.lookAt(spot.support.position.offset(0.5, 1, 0.5), true);
        }
        const face = spot.support.position.offset(0, 1, 0).subtract(spot.support.position);
        await bot.placeBlock(spot.support, face);
        await new Promise(resolve => setTimeout(resolve, 350));
        const placed = bot.blockAt(spot.target);
        const verified = Boolean(placed && placed.name === itemName);
        return {
            ok: verified,
            verified,
            position: { x: spot.target.x, y: spot.target.y, z: spot.target.z },
            reason: verified ? `${itemName} placement verified in the world.` : `Placement returned but the target block is not ${itemName}.`
        };
    } catch (error) {
        return { ok: false, verified: false, reason: `${itemName} placement failed: ` + error.message };
    } finally {
        if (previous) {
            try { await bot.equip(previous, 'hand'); } catch {}
        }
    }
}

async function executeAdventureCrafting(bot, action) {
    if (action?.action === 'place_crafting_table') return placeAdventureBlock(bot, 'crafting_table');
    if (action?.action === 'place_furnace') return placeAdventureBlock(bot, 'furnace');
    if (!action || action.action !== 'craft' || !action.itemName) {
        return { ok: false, verified: false, reason: 'No valid Adventure crafting action was supplied.' };
    }
    const result = await executeCrafting(bot, action.itemName, action.count || 1, { allowProtectedIngredients: action.allowProtectedIngredients === true });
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
    isAirBlock,
    findCraftingTablePlacement,
    placeAdventureCraftingTable: bot => placeAdventureBlock(bot, 'crafting_table'),
    placeAdventureBlock,
    findNearbyBlock,
    planAdventureCrafting,
    executeAdventureCrafting
};
