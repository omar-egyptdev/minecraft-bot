'use strict';

const { createInventorySnapshot } = require('../help/inventory');
const { FOOD_CROPS, TREE_LOGS, ORE_TOOL_RANK, hasNearbyMob } = require('./resources');

const CROP_DROPS = Object.freeze({
    wheat: 'wheat',
    carrots: 'carrot',
    potatoes: 'potato',
    beetroots: 'beetroot'
});
const REPLANT_ITEMS = Object.freeze({
    wheat: 'wheat_seeds',
    carrots: 'carrot',
    potatoes: 'potato',
    beetroots: 'beetroot_seeds'
});

function vector(bot, position) {
    const Vector = bot?.entity?.position?.constructor;
    if (typeof Vector !== 'function') throw new Error('Position vector is unavailable.');
    return new Vector(position.x, position.y, position.z);
}

function getBlock(bot, position) {
    try { return bot.blockAt(vector(bot, position)); } catch { return null; }
}

function itemCount(bot, name) {
    return createInventorySnapshot(bot).items
        .filter(item => item.name === name)
        .reduce((total, item) => total + item.count, 0);
}

function cropAge(block) {
    let properties = {};
    try { properties = typeof block.getProperties === 'function' ? block.getProperties() : {}; } catch {}
    const age = Number(properties.age ?? block.metadata);
    return Number.isFinite(age) ? age : null;
}

function targetDistance(bot, position) {
    const p = bot.entity.position;
    return Math.sqrt((p.x - (position.x + 0.5)) ** 2 +
        (p.y - (position.y + 0.5)) ** 2 +
        (p.z - (position.z + 0.5)) ** 2);
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitForInventoryIncrease(bot, itemName, before, timeoutMs = 3500) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (itemCount(bot, itemName) > before) return true;
        await delay(250);
    }
    return itemCount(bot, itemName) > before;
}

function findInventoryItem(bot, name) {
    const slots = bot?.inventory?.slots || [];
    for (let slot = 5; slot < slots.length; slot++) {
        if (slots[slot]?.name === name && slots[slot].count > 0) return slots[slot];
    }
    return null;
}

async function replantCrop(bot, target, options = {}) {
    const seedName = REPLANT_ITEMS[target.block];
    if (!seedName || options.replant === false) return { attempted: false, verified: false, reason: 'Replanting is not applicable or disabled.' };
    const seed = findInventoryItem(bot, seedName);
    if (!seed) return { attempted: false, verified: false, reason: `No ${seedName} available to replant.` };

    const below = { x: target.position.x, y: target.position.y - 1, z: target.position.z };
    const farmland = getBlock(bot, below);
    if (!farmland || farmland.name !== 'farmland') {
        return { attempted: false, verified: false, reason: 'Crop is not on verified farmland.' };
    }

    const previousHeld = bot.heldItem || null;
    const previousSlot = Number.isInteger(bot.quickBarSlot) ? bot.quickBarSlot : 0;
    try {
        await bot.equip(seed, 'hand');
        const face = vector(bot, { x: 0, y: 1, z: 0 });
        await bot.placeBlock(farmland, face);
        await delay(350);
        const planted = getBlock(bot, target.position);
        return {
            attempted: true,
            verified: planted?.name === target.block,
            reason: planted?.name === target.block ? 'Crop replanted and verified.' : 'Placement was attempted but crop regrowth was not verified.'
        };
    } catch (error) {
        return { attempted: true, verified: false, reason: `Replant failed: ${error.message}` };
    } finally {
        if (previousHeld) {
            try { await bot.equip(previousHeld, 'hand'); } catch { try { bot.setQuickBarSlot(previousSlot); } catch {} }
        } else {
            try { bot.setQuickBarSlot(previousSlot); } catch {}
        }
    }
}

/**
 * Break exactly one freshly revalidated resource block. No pathing, combat,
 * container access, block placement (except optional crop replant), or drops.
 */
async function gatherAdventureResource(bot, target, options = {}) {
    if (!bot?.entity?.position || !bot.inventory?.slots || typeof bot.dig !== 'function') {
        return { ok: false, verified: false, reason: 'Required Mineflayer inventory/dig APIs are unavailable.' };
    }
    if (!target?.position || ![target.position.x, target.position.y, target.position.z].every(Number.isFinite)) {
        return { ok: false, verified: false, reason: 'Resource target position is invalid.' };
    }
    if (!['wood', 'food', 'mining'].includes(target.kind)) {
        return { ok: false, verified: false, reason: 'Unsupported Adventure resource kind.' };
    }
    const maxReach = Number.isFinite(options.maxReach) ? Math.max(2, Math.min(4.5, options.maxReach)) : 4.5;
    if (targetDistance(bot, target.position) > maxReach) {
        return { ok: false, verified: false, reason: 'Resource is outside the safe interaction range.' };
    }

    const block = getBlock(bot, target.position);
    if (!block || block.name !== target.block || block.diggable === false) {
        return { ok: false, verified: false, reason: 'Resource changed or is no longer diggable; rescan required.' };
    }

    let previousSlot = Number.isInteger(bot.quickBarSlot) ? bot.quickBarSlot : 0;
    const previousHeld = bot.heldItem || null;
    let expectedDrop;
    let equippedTool = null;
    if (target.kind === 'mining') {
        if (!Object.hasOwn(ORE_TOOL_RANK, block.name)) return { ok: false, verified: false, reason: 'Block is not an approved exposed mining target.' };
        const faces = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
        let exposed = false;
        let hazardousFace = false;
        for (const [dx,dy,dz] of faces) {
            const adjacent = getBlock(bot, { x: target.position.x + dx, y: target.position.y + dy, z: target.position.z + dz });
            if (adjacent && ['lava', 'flowing_lava', 'water', 'flowing_water'].includes(adjacent.name)) hazardousFace = true;
            if (adjacent?.name === 'air') exposed = true;
        }
        if (!exposed || hazardousFace || hasNearbyMob(bot, target.position, 8)) return { ok: false, verified: false, reason: 'Mining target is no longer safely exposed or a mob is nearby; refusing to dig.' };
        const drops = {
            stone: 'cobblestone', coal_ore: 'coal', deepslate_coal_ore: 'coal',
            iron_ore: 'raw_iron', deepslate_iron_ore: 'raw_iron',
            copper_ore: 'raw_copper', deepslate_copper_ore: 'raw_copper',
            gold_ore: 'raw_gold', deepslate_gold_ore: 'raw_gold',
            redstone_ore: 'redstone', deepslate_redstone_ore: 'redstone',
            lapis_ore: 'lapis_lazuli', deepslate_lapis_ore: 'lapis_lazuli',
            diamond_ore: 'diamond', deepslate_diamond_ore: 'diamond',
            emerald_ore: 'emerald', deepslate_emerald_ore: 'emerald'
        };
        expectedDrop = drops[block.name];
        const inventory = createInventorySnapshot(bot);
        const bestPickaxe = inventory.items.filter(item => item.name.endsWith('_pickaxe'))
            .sort((a,b) => {
                const rank = name => name.startsWith('netherite_') ? 4 : name.startsWith('diamond_') ? 3 : name.startsWith('iron_') ? 2 : name.startsWith('stone_') ? 1 : name.startsWith('wooden_') ? 0.5 : 0;
                return rank(b.name) - rank(a.name);
            })[0];
        const pickRank = bestPickaxe ? (bestPickaxe.name.startsWith('netherite_') ? 4 : bestPickaxe.name.startsWith('diamond_') ? 3 : bestPickaxe.name.startsWith('iron_') ? 2 : bestPickaxe.name.startsWith('stone_') ? 1 : bestPickaxe.name.startsWith('wooden_') ? 0.5 : 0) : 0;
        if (!bestPickaxe || pickRank < ORE_TOOL_RANK[block.name]) {
            return { ok: false, verified: false, reason: `A pickaxe of tier ${ORE_TOOL_RANK[block.name]} or higher is required; refusing to destroy this block without its drop.` };
        }
        const stack = bot.inventory.slots[bestPickaxe.slot];
        if (stack) { try { await bot.equip(stack, 'hand'); equippedTool = stack; } catch { return { ok: false, verified: false, reason: 'Required pickaxe could not be equipped.' }; } }
    } else if (target.kind === 'wood') {
        if (!TREE_LOGS.includes(block.name)) return { ok: false, verified: false, reason: 'Block is not an approved tree log.' };
        expectedDrop = block.name;
        const species = block.name.replace(/_log$/, '');
        let hasLeaves = false;
        for (let dx = -3; dx <= 3 && !hasLeaves; dx++) {
            for (let dy = -2; dy <= 3 && !hasLeaves; dy++) {
                for (let dz = -3; dz <= 3 && !hasLeaves; dz++) {
                    if (!dx && !dy && !dz) continue;
                    const nearby = getBlock(bot, { x: target.position.x + dx, y: target.position.y + dy, z: target.position.z + dz });
                    if (nearby?.name?.startsWith(species + '_') && nearby.name.endsWith('_leaves')) hasLeaves = true;
                }
            }
        }
        if (!hasLeaves) return { ok: false, verified: false, reason: 'Matching tree leaves are no longer visible; refusing to break the log.' };
    } else {
        if (!Object.hasOwn(FOOD_CROPS, block.name)) return { ok: false, verified: false, reason: 'Block is not an approved food crop.' };
        const age = cropAge(block);
        if (age === null || age < FOOD_CROPS[block.name]) {
            return { ok: false, verified: false, reason: 'Crop is no longer mature; refusing to harvest.' };
        }
        expectedDrop = CROP_DROPS[block.name];
        if (!expectedDrop) return { ok: false, verified: false, reason: 'Crop drop is not supported.' };
        if (options.replant !== false) {
            const seedName = REPLANT_ITEMS[block.name];
            const below = { x: target.position.x, y: target.position.y - 1, z: target.position.z };
            const farmland = getBlock(bot, below);
            if (!seedName || !findInventoryItem(bot, seedName) || farmland?.name !== 'farmland') {
                return { ok: false, verified: false, reason: 'Refusing to harvest a crop unless its replant item and farmland are verified.' };
            }
        }
    }

    if (target.kind === 'wood') {
        const inventory = createInventorySnapshot(bot);
        const axe = inventory.items
            .filter(item => item.name.endsWith('_axe') && item.count > 0)
            .sort((a, b) => {
                const rank = name => name.startsWith('netherite_') ? 5 : name.startsWith('diamond_') ? 4 :
                    name.startsWith('iron_') ? 3 : name.startsWith('stone_') ? 2 : name.startsWith('golden_') ? 1 : 0;
                return rank(b.name) - rank(a.name);
            })[0];
        if (axe) {
            const stack = bot.inventory.slots[axe.slot];
            if (stack) {
                try { await bot.equip(stack, 'hand'); equippedTool = stack; } catch {}
            }
        }
    }

    const before = itemCount(bot, expectedDrop);
    try {
        const refreshed = getBlock(bot, target.position);
        if (!refreshed || refreshed.name !== target.block || refreshed.diggable === false) {
            return { ok: false, verified: false, reason: 'Resource changed before the dig started.' };
        }
        await bot.dig(refreshed);
        const verified = await waitForInventoryIncrease(bot, expectedDrop, before, options.dropTimeoutMs || 3500);
        let replant = null;
        if (target.kind === 'food' && verified && options.replant !== false) {
            replant = await replantCrop(bot, target, options);
        }
        return {
            ok: true,
            verified,
            kind: target.kind,
            block: target.block,
            drop: expectedDrop,
            collected: verified,
            replant,
            reason: verified
                ? `Collected ${expectedDrop}; inventory increase verified.`
                : `Broke ${target.block}, but ${expectedDrop} was not confirmed in inventory before timeout.`
        };
    } catch (error) {
        return { ok: false, verified: false, reason: `Gather action failed: ${error.message}` };
    } finally {
        if (equippedTool && bot.entity && !options.keepToolEquipped) {
            try {
                if (previousHeld) await bot.equip(previousHeld, 'hand');
                else bot.setQuickBarSlot(previousSlot);
            } catch {
                try { bot.setQuickBarSlot(previousSlot); } catch {}
            }
        }
    }
}

module.exports = { gatherAdventureResource, waitForInventoryIncrease, replantCrop };
