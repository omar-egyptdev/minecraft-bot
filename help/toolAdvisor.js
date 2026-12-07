'use strict';

const TOOL_FOR_BLOCK = [
    { tool: 'pickaxe', test: name => /(?:_ore|stone|deepslate|cobblestone|netherrack|obsidian|bricks|concrete|terracotta)/.test(name) },
    { tool: 'axe', test: name => /(?:_log|_wood|_stem|_hyphae|_planks|chest|crafting_table|barrel|bookshelf)/.test(name) },
    { tool: 'shovel', test: name => /(?:dirt|grass_block|sand|gravel|clay|snow|soul_sand|soul_soil|mud)$/.test(name) },
    { tool: 'hoe', test: name => /(?:leaves|hay_block|target|sponge|wet_sponge)$/.test(name) }
];

const TASK_TOOL = [
    { tool: 'pickaxe', test: /\b(?:mine|dig out|break stone|ore|mining)\b/i },
    { tool: 'axe', test: /\b(?:chop|cut down|wood|tree|logs?)\b/i },
    { tool: 'shovel', test: /\b(?:dig|clear dirt|sand|gravel|snow)\b/i },
    { tool: 'hoe', test: /\b(?:farm|till|plant|farmland|crops?)\b/i }
];

function chooseBestTool(tool, recommendations) {
    const item = recommendations && recommendations[tool];
    return item ? { tool, item: item.name, slot: item.slot, count: item.count } : { tool, item: null, slot: null, count: 0 };
}

function recommendToolForBlock(blockName, inventoryItems, recommendEquipment) {
    const name = String(blockName || '').trim().toLowerCase();
    if (!name) return { ok: false, reason: 'Specify a block name.' };
    const rule = TOOL_FOR_BLOCK.find(entry => entry.test(name));
    if (!rule) return { ok: false, block: name, reason: 'No reliable tool rule is known for this block.' };
    const recommendations = recommendEquipment(inventoryItems);
    const result = chooseBestTool(rule.tool, recommendations);
    return {
        ok: Boolean(result.item),
        block: name,
        ...result,
        reason: result.item ? 'Recommended tool based on the block category and available material tier.' : 'No matching tool was found in inventory.'
    };
}

function recommendToolForTask(taskDescription, inventoryItems, recommendEquipment) {
    const task = String(taskDescription || '').trim();
    if (!task) return { ok: false, reason: 'Describe the task.' };
    const rule = TASK_TOOL.find(entry => entry.test.test(task));
    if (!rule) return { ok: false, task, reason: 'No reliable tool rule is known for this task.' };
    const recommendations = recommendEquipment(inventoryItems);
    const result = chooseBestTool(rule.tool, recommendations);
    return {
        ok: Boolean(result.item),
        task,
        ...result,
        reason: result.item ? 'Recommended tool based on the task and available material tier.' : 'No matching tool was found in inventory.'
    };
}

module.exports = { recommendToolForBlock, recommendToolForTask };
