'use strict';

const MAX_BLUEPRINT_BLOCKS = 256;
const MAX_BLUEPRINT_AXIS = 16;
const FORBIDDEN_BLOCKS = new Set([
    'air', 'cave_air', 'void_air', 'lava', 'flowing_lava', 'water',
    'flowing_water', 'fire', 'soul_fire', 'tnt', 'bedrock', 'barrier',
    'command_block', 'chain_command_block', 'repeating_command_block',
    'structure_block', 'end_portal', 'end_gateway'
]);

function validateBlueprint(blueprint, registry = {}) {
    const errors = [];
    if (!blueprint || typeof blueprint !== 'object' || Array.isArray(blueprint)) {
        return { valid: false, errors: ['Blueprint must be an object.'] };
    }
    if (typeof blueprint.name !== 'string' || !blueprint.name.trim()) errors.push('Blueprint requires a name.');
    if (!Array.isArray(blueprint.blocks) || blueprint.blocks.length === 0) {
        errors.push('Blueprint must contain at least one block.');
        return { valid: false, errors };
    }
    if (blueprint.blocks.length > MAX_BLUEPRINT_BLOCKS) errors.push('Blueprint exceeds the 256-block safety limit.');

    const blocksByName = registry.blocksByName || {};
    const occupied = new Set();
    for (let index = 0; index < Math.min(blueprint.blocks.length, MAX_BLUEPRINT_BLOCKS); index++) {
        const block = blueprint.blocks[index];
        if (!block || typeof block !== 'object') {
            errors.push('Block entry ' + index + ' is invalid.');
            continue;
        }
        const { x, y, z } = block;
        if (![x, y, z].every(Number.isInteger) ||
            x < 0 || y < 0 || z < 0 ||
            x >= MAX_BLUEPRINT_AXIS || y >= MAX_BLUEPRINT_AXIS || z >= MAX_BLUEPRINT_AXIS) {
            errors.push('Block entry ' + index + ' has coordinates outside the 16x16x16 blueprint bounds.');
            continue;
        }
        const name = String(block.name || '').trim().toLowerCase();
        if (!name) {
            errors.push('Block entry ' + index + ' is missing a block name.');
            continue;
        }
        if (FORBIDDEN_BLOCKS.has(name)) {
            errors.push('Block ' + name + ' is forbidden in safe blueprints.');
            continue;
        }
        if (!blocksByName[name]) {
            errors.push('Unknown block name: ' + name + '.');
            continue;
        }
        const key = x + ',' + y + ',' + z;
        if (occupied.has(key)) {
            errors.push('Duplicate placement coordinates: ' + key + '.');
            continue;
        }
        occupied.add(key);
    }
    return { valid: errors.length === 0, errors };
}

function previewBlueprint(blueprint, inventorySnapshot, registry = {}) {
    const validation = validateBlueprint(blueprint, registry);
    if (!validation.valid) return { valid: false, validation, placements: [], requiredBlocks: {}, missingBlocks: [] };

    const requiredBlocks = {};
    for (const block of blueprint.blocks) {
        const name = block.name.toLowerCase();
        requiredBlocks[name] = (requiredBlocks[name] || 0) + 1;
    }
    const availableBlocks = {};
    for (const item of inventorySnapshot?.items || []) {
        if (item && typeof item.name === 'string') {
            availableBlocks[item.name] = (availableBlocks[item.name] || 0) + (Number(item.count) || 0);
        }
    }
    const missingBlocks = Object.entries(requiredBlocks)
        .map(([name, required]) => ({ name, required, available: availableBlocks[name] || 0 }))
        .filter(entry => entry.available < entry.required);

    return {
        valid: true,
        buildable: missingBlocks.length === 0,
        name: blueprint.name,
        blockCount: blueprint.blocks.length,
        requiredBlocks,
        missingBlocks,
        placements: blueprint.blocks.map(block => ({
            x: block.x, y: block.y, z: block.z, name: block.name.toLowerCase()
        })),
        actionsTaken: false,
        requiresOwnerApproval: true
    };
}

module.exports = {
    MAX_BLUEPRINT_BLOCKS,
    MAX_BLUEPRINT_AXIS,
    FORBIDDEN_BLOCKS,
    validateBlueprint,
    previewBlueprint
};
