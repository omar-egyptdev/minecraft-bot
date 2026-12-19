'use strict';

const { createInventorySnapshot } = require('../help/inventory');
const { findNearbyBlock } = require('./crafting');

const SMELTABLE = Object.freeze([
    'raw_iron', 'raw_gold', 'raw_copper',
    'beef', 'chicken', 'porkchop', 'mutton', 'rabbit', 'potato'
]);
const FUEL_PRIORITY = Object.freeze(['coal', 'charcoal', 'blaze_rod', 'oak_planks', 'spruce_planks', 'birch_planks', 'oak_log']);

function count(items, name) {
    return (items || []).filter(item => item.name === name).reduce((n, item) => n + item.count, 0);
}
function inventoryStack(bot, name) {
    return (bot?.inventory?.slots || []).slice(5).map((item, index) => item ? { ...item, slot: index + 5 } : null)
        .find(item => item && item.name === name && item.count > 0) || null;
}
function planSmelting(bot) {
    if (!bot?.inventory?.slots || typeof bot.openFurnace !== 'function') return { actionable: false, reason: 'Furnace APIs are unavailable.' };
    const furnaceBlock = findNearbyBlock(bot, 'furnace', 5);
    if (!furnaceBlock) return { actionable: false, reason: 'A placed furnace is needed before smelting.' };
    const items = createInventorySnapshot(bot).items;
    const inputName = SMELTABLE.find(name => count(items, name) > 0) || null;
    const fuelName = FUEL_PRIORITY.find(name => count(items, name) > 0) || null;
    if (inputName && !fuelName) return { actionable: false, needsFuel: true, reason: 'Raw materials are ready, but no safe furnace fuel is available; gather coal or use spare planks.' };
    return {
        actionable: true, action: 'smelt', furnacePosition: { x: furnaceBlock.position.x, y: furnaceBlock.position.y, z: furnaceBlock.position.z },
        inputName, fuelName, count: inputName ? Math.min(8, count(items, inputName)) : 0,
        reason: inputName ? 'Smelt ' + inputName.replace(/_/g, ' ') + ' using ' + fuelName.replace(/_/g, ' ') + '.' : 'Check the furnace for completed output.'
    };
}

/**
 * One non-blocking furnace service pass: collect completed output first, otherwise
 * load a bounded batch and fuel. The furnace continues smelting server-side after close.
 */
async function executeSmelting(bot, plan) {
    if (!plan || plan.action !== 'smelt' || typeof bot?.openFurnace !== 'function') {
        return { ok: false, verified: false, reason: 'No valid smelting action was supplied.' };
    }
    const position = plan.furnacePosition;
    const Vector = bot.entity?.position?.constructor;
    if (!Vector || !position) return { ok: false, verified: false, reason: 'Furnace position is unavailable.' };
    let furnace;
    try {
        const block = bot.blockAt(new Vector(position.x, position.y, position.z));
        if (!block || block.name !== 'furnace') return { ok: false, verified: false, reason: 'Furnace is no longer at the planned position.' };
        furnace = await bot.openFurnace(block);
        const output = typeof furnace.outputItem === 'function' ? furnace.outputItem() : null;
        if (output && output.count > 0) {
            const before = createInventorySnapshot(bot).items.reduce((n, item) => n + item.count, 0);
            await furnace.takeOutput();
            const after = createInventorySnapshot(bot).items.reduce((n, item) => n + item.count, 0);
            return { ok: true, verified: after > before, collected: output.name, reason: after > before ? 'Collected smelted ' + output.name + '.' : 'Furnace output collection was not verified in inventory.' };
        }

        const input = typeof furnace.inputItem === 'function' ? furnace.inputItem() : null;
        const fuel = typeof furnace.fuelItem === 'function' ? furnace.fuelItem() : null;
        if (input) return { ok: true, verified: true, processing: true, reason: 'The furnace is still smelting; the bot will collect the output on a later pass.' };
        if (!plan.inputName) return { ok: true, verified: true, idle: true, reason: 'No pending furnace output or input was found.' };
        let loadedInput = false, loadedFuel = false;
        if (!input) {
            const stack = inventoryStack(bot, plan.inputName);
            if (!stack) return { ok: false, verified: false, reason: 'No ' + plan.inputName + ' remains in inventory.' };
            await furnace.putInput(stack.type, Math.min(8, stack.count));
            loadedInput = true;
        }
        if (!fuel) {
            const stack = inventoryStack(bot, plan.fuelName);
            if (!stack) return { ok: false, verified: false, reason: 'No ' + plan.fuelName + ' remains in inventory.' };
            await furnace.putFuel(stack.type, Math.min(1, stack.count));
            loadedFuel = true;
        }
        return { ok: true, verified: loadedInput || loadedFuel, started: loadedInput || loadedFuel, reason: loadedInput || loadedFuel ? 'Loaded furnace with ' + (loadedInput ? plan.inputName : 'existing input') + ' and ' + (loadedFuel ? plan.fuelName : 'existing fuel') + '; smelting continues in the background.' : 'Furnace is already processing its current batch.' };
    } catch (error) {
        return { ok: false, verified: false, reason: 'Smelting operation failed: ' + error.message };
    } finally {
        try { furnace?.close(); } catch {}
    }
}

module.exports = { SMELTABLE, FUEL_PRIORITY, planSmelting, executeSmelting };
