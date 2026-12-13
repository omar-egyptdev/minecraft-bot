'use strict';

const NEVER_BREAK = new Set([
    'air', 'cave_air', 'void_air', 'bedrock', 'barrier', 'command_block',
    'chain_command_block', 'repeating_command_block', 'structure_block', 'jigsaw',
    'end_portal_frame', 'end_portal', 'end_gateway', 'nether_portal', 'obsidian',
    'crying_obsidian', 'cobblestone', 'spawner', 'hay_block', 'target', 'sponge', 'wet_sponge', 'chest', 'trapped_chest', 'ender_chest', 'barrel',
    'furnace', 'blast_furnace', 'smoker', 'crafting_table', 'anvil', 'chipped_anvil',
    'damaged_anvil', 'enchanting_table', 'beacon', 'hopper', 'dispenser', 'dropper',
    'brewing_stand', 'jukebox', 'note_block'
]);
// Avoid ores, valuables, and recognizable player-build components. Minecraft does
// not expose a reliable natural-vs-player-placed flag for ordinary blocks.
const NEVER_BREAK_PATTERN = /(?:_ore$|ancient_debris|diamond|emerald|netherite|shulker_box|(?:_planks|_bricks|_glass|_wool|_concrete|_terracotta|_stairs|_slab|_fence|_wall|_button|_pressure_plate|_torch|_lantern|_carpet)$|(?:^|_)(?:sign|wall_sign|banner|bed|door|trapdoor|fence_gate)$)/;
const MOVEMENT_CONTROLS = new Set(['forward', 'back', 'left', 'right', 'jump', 'sprint']);

function getFrontObstruction(bot) {
    const entity = bot?.entity;
    const p = entity?.position;
    if (!p || !Number.isFinite(entity.yaw) || typeof bot.blockAt !== 'function') return null;
    const Vector = p.constructor;
    if (typeof Vector !== 'function') return null;
    const x = Math.floor(p.x - Math.sin(entity.yaw) * 0.8);
    const z = Math.floor(p.z + Math.cos(entity.yaw) * 0.8);
    const y = Math.floor(p.y);
    for (const target of [{ x, y, z }, { x, y: y + 1, z }]) {
        let block;
        try { block = bot.blockAt(new Vector(target.x, target.y, target.z)); } catch {}
        if (!block?.name || NEVER_BREAK.has(block.name) || NEVER_BREAK_PATTERN.test(block.name)) continue;
        if (block.diggable !== true || block.boundingBox !== 'block' || block.entity || block.blockEntity || block.signText) continue;
        const distance = Math.hypot(p.x - target.x - 0.5, p.y + 1 - target.y - 0.5, p.z - target.z - 0.5);
        if (distance <= 4.5) return { block, position: target };
    }
    return null;
}

function createObstacleClearer(options = {}) {
    const snapshotInventory = options.createInventorySnapshot || (() => ({ available: false, items: [] }));
    const recommendTool = options.recommendToolForBlock || (() => ({ ok: false }));
    const recommendEquipment = options.recommendEquipment || (() => ({}));
    const canClear = options.canClear || (() => true);
    const onResult = options.onResult || (() => {});
    const retryMs = Math.max(250, Math.min(5000, options.retryCooldownMs || 1200));
    const verifyMs = Math.max(250, Math.min(3000, options.verifyTimeoutMs || 1500));
    let busy = false;
    let lastAttempt = 0;
    let generation = 0;

    async function clear(bot, target, tool, run) {
        const held = bot.heldItem || null;
        const slot = Number.isInteger(bot.quickBarSlot) ? bot.quickBarSlot : 0;
        let result;
        try {
            if (run !== generation || !canClear()) {
                result = { ok: false, reason: 'Obstacle clearing was cancelled.' };
                return result;
            }
            const Vector = bot.entity.position.constructor;
            const pos = target.position;
            const block = bot.blockAt(new Vector(pos.x, pos.y, pos.z));
            if (!block || block.name !== target.block.name || block.diggable !== true || block.boundingBox !== 'block') {
                result = { ok: false, reason: 'The obstruction changed before mining; movement will be retried.' };
                return result;
            }
            const stack = bot.inventory?.slots?.[tool.slot];
            if (!stack || stack.name !== tool.item || stack.count < 1) {
                result = { ok: false, reason: 'The recommended tool is no longer available.' };
                return result;
            }
            await bot.equip(stack, 'hand');
            if (run !== generation || !canClear()) {
                result = { ok: false, reason: 'Obstacle clearing was cancelled before digging.' };
                return result;
            }
            if (bot.heldItem?.name !== tool.item) {
                result = { ok: false, reason: 'The selected tool could not be verified.' };
                return result;
            }
            await bot.dig(block);
            const deadline = Date.now() + verifyMs;
            let removed = false;
            while (Date.now() < deadline && run === generation && canClear()) {
                const after = bot.blockAt(new Vector(pos.x, pos.y, pos.z));
                if (after && after.name !== target.block.name) { removed = true; break; }
                await new Promise(resolve => setTimeout(resolve, 100));
            }
            result = removed && run === generation
                ? { ok: true, block: target.block.name, tool: tool.item, reason: 'Cleared ' + target.block.name + ' with ' + tool.item + '.' }
                : { ok: false, block: target.block.name, tool: tool.item, reason: 'Could not verify obstacle removal; movement recovery stopped.' };
            return result;
        } catch (error) {
            result = { ok: false, reason: 'Obstacle clearing failed: ' + error.message };
            return result;
        } finally {
            try {
                if (held) await bot.equip(held, 'hand');
                else if (typeof bot.setQuickBarSlot === 'function') bot.setQuickBarSlot(slot);
            } catch { try { bot.setQuickBarSlot(slot); } catch {} }
            if (run === generation) busy = false;
            if (result) onResult(result);
        }
    }

    function handleMovementIntent(bot) {
        if (busy) return true;
        if (!bot?.entity?.isCollidedHorizontally || Date.now() - lastAttempt < retryMs) return false;
        const obstruction = getFrontObstruction(bot);
        if (!obstruction) return false;
        const inventory = snapshotInventory(bot);
        if (!inventory.available) return false;
        const tool = recommendTool(obstruction.block.name, inventory.items, recommendEquipment);
        if (!tool?.ok || !Number.isInteger(tool.slot)) return false;
        lastAttempt = Date.now();
        busy = true;
        const run = generation;
        const target = { ...obstruction, block: { name: obstruction.block.name } };
        clear(bot, target, tool, run).catch(error => {
            if (run === generation) busy = false;
            onResult({ ok: false, reason: 'Obstacle recovery error: ' + error.message });
        });
        return true;
    }

    return {
        handleMovementIntent,
        isBusy: () => busy,
        reset() { generation++; busy = false; lastAttempt = 0; }
    };
}

module.exports = { NEVER_BREAK, MOVEMENT_CONTROLS, getFrontObstruction, createObstacleClearer };
