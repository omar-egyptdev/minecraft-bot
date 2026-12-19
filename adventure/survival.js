'use strict';

const { createInventorySnapshot } = require('../help/inventory');
const { findNearbyBlock } = require('./crafting');

function count(items, name) {
    return (items || []).filter(item => item.name === name).reduce((sum, item) => sum + item.count, 0);
}
function bestPickaxeRank(items) {
    const pickaxes = (items || []).filter(item => item.name.endsWith('_pickaxe'));
    if (!pickaxes.length) return 0;
    const name = pickaxes.sort((a,b) => rank(b.name) - rank(a.name))[0].name;
    return rank(name);
}
function rank(name) {
    if (name.startsWith('netherite_')) return 4;
    if (name.startsWith('diamond_')) return 3;
    if (name.startsWith('iron_')) return 2;
    if (name.startsWith('stone_')) return 1;
    if (name.startsWith('wooden_')) return 0.5;
    return 0;
}
function nearest(targets, predicate = () => true) {
    return (targets || []).filter(predicate).sort((a,b) => a.distance - b.distance);
}

/**
 * Selects only shallow, exposed mining targets. The scanner never proposes
 * digging downward, opening caves, or breaking blocks without a suitable pickaxe.
 */
function planSurvivalResourceNeed(bot, resources = {}) {
    const snapshot = createInventorySnapshot(bot);
    if (!snapshot.available) return { action: 'wait', reason: 'Inventory is unavailable.' };
    const items = snapshot.items;
    const wood = resources.wood || [];
    const food = resources.food || [];
    const mining = resources.mining || [];
    const has = name => count(items, name) > 0;
    const logs = items.filter(item => /(?:_log|_wood)$/.test(item.name)).reduce((n,item)=>n+item.count,0);
    const foodCount = items.filter(item => item.isCommonFood).reduce((n,item)=>n+item.count,0);
    if ((Number.isFinite(bot.food) && bot.food <= 10 || foodCount < 2) && food.length) {
        return { action: 'gather', kind: 'food', targets: food, reason: 'Protect the food reserve before continuing resource progression.' };
    }
    const planks = items.filter(item => /_planks$/.test(item.name)).reduce((n,item)=>n+item.count,0);
    const table = has('crafting_table');
    const woodenPick = items.some(item => item.name === 'wooden_pickaxe');
    const stonePick = items.some(item => item.name === 'stone_pickaxe') || bestPickaxeRank(items) >= 1;
    const ironPick = bestPickaxeRank(items) >= 2;
    const cobble = count(items, 'cobblestone');
    const furnaceReady = has('furnace') || Boolean(findNearbyBlock(bot, 'furnace', 5));
    const rawIron = count(items, 'raw_iron');
    const rawSmeltables = rawIron + count(items, 'raw_gold') + count(items, 'raw_copper');
    const iron = count(items, 'iron_ingot');
    const diamonds = count(items, 'diamond');
    const coal = count(items, 'coal') + count(items, 'charcoal');

    if (!table && !has('crafting_table') && logs + planks < 4) {
        return wood.length ? { action: 'gather', kind: 'wood', targets: wood, reason: 'Gather starter logs for planks and a crafting table.' } : { action: 'explore', reason: 'Looking for a tree to start the tool progression.' };
    }
    if (!woodenPick && !stonePick && !ironPick) {
        return wood.length ? { action: 'gather', kind: 'wood', targets: wood, reason: 'Gather wood for the first pickaxe.' } : { action: 'explore', reason: 'Looking for starter wood.' };
    }
    if (!stonePick && cobble < 3) {
        const target = nearest(mining, item => item.block === 'stone' || item.block === 'coal_ore' || item.block === 'deepslate_coal_ore');
        return target.length ? { action: 'gather', kind: 'mining', targets: target, reason: 'Mine exposed stone with the wooden pickaxe to unlock stone tools.' } : { action: 'explore', reason: 'Searching for exposed stone.' };
    }
    if (!furnaceReady && cobble < 8) {
        const target = nearest(mining, item => item.block === 'stone');
        return target.length ? { action: 'gather', kind: 'mining', targets: target, reason: 'Collect cobblestone for a furnace.' } : { action: 'explore', reason: 'Searching for exposed stone to craft a furnace.' };
    }
    const furnaceReady = has('furnace') || Boolean(findNearbyBlock(bot, 'furnace', 5));
    const sparePlanks = items.filter(item => /_planks$/.test(item.name)).reduce((n,item)=>n+item.count,0);
    if (rawSmeltables > 0 && furnaceReady && (coal > 0 || sparePlanks > 0)) {
        return { action: 'smelt', reason: 'Raw iron is ready for furnace processing.' };
    }
    if (rawSmeltables > 0 && furnaceReady && coal === 0 && sparePlanks === 0) {
        const coalOre = nearest(mining, item => item.block === 'coal_ore' || item.block === 'deepslate_coal_ore');
        return coalOre.length ? { action: 'gather', kind: 'mining', targets: coalOre, reason: 'Gather coal to fuel the furnace.' } : { action: 'explore', reason: 'Searching for exposed coal to fuel iron smelting.' };
    }
    if (rawSmeltables > 0 && !furnaceReady && cobble < 8) {
        const target = nearest(mining, item => item.block === 'stone');
        return target.length ? { action: 'gather', kind: 'mining', targets: target, reason: 'Collect cobblestone to craft a furnace for the raw iron.' } : { action: 'explore', reason: 'Searching for exposed stone to craft a furnace.' };
    }
    if (!ironPick && iron < 3) {
        if (!coal && mining.some(item => item.block === 'coal_ore' || item.block === 'deepslate_coal_ore')) {
            return { action: 'gather', kind: 'mining', targets: nearest(mining, item => item.block === 'coal_ore' || item.block === 'deepslate_coal_ore'), reason: 'Gather coal for iron smelting.' };
        }
        const ironOre = nearest(mining, item => item.block === 'iron_ore' || item.block === 'deepslate_iron_ore');
        if (ironOre.length) return { action: 'gather', kind: 'mining', targets: ironOre, reason: 'Mine exposed iron ore with a stone pickaxe.' };
        if (!coal) {
            const coalOre = nearest(mining, item => item.block === 'coal_ore' || item.block === 'deepslate_coal_ore');
            if (coalOre.length) return { action: 'gather', kind: 'mining', targets: coalOre, reason: 'Gather coal to fuel iron smelting.' };
        }
        return { action: 'explore', reason: 'Searching for exposed iron ore and coal.' };
    }
    if (ironPick && diamonds < 3) {
        const diamondOre = nearest(mining, item => item.block === 'diamond_ore' || item.block === 'deepslate_diamond_ore');
        if (diamondOre.length) return { action: 'gather', kind: 'mining', targets: diamondOre, reason: 'Mine exposed diamond ore with an iron pickaxe.' };
    }
    if (foodCount < 3 && food.length) return { action: 'gather', kind: 'food', targets: food, reason: 'Replenish the ordinary food reserve.' };
    return { action: 'explore', reason: 'No immediate safe survival resource is required.' };
}

module.exports = { planSurvivalResourceNeed, bestPickaxeRank, count };
