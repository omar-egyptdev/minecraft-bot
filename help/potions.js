'use strict';

function unwrap(value, depth = 0) {
    if (depth > 12 || value === null || value === undefined) return value;
    if (Array.isArray(value)) return value.map(entry => unwrap(entry, depth + 1));
    if (typeof value !== 'object') return value;
    if (Object.prototype.hasOwnProperty.call(value, 'value') &&
        (typeof value.type === 'string' || Object.keys(value).length <= 2)) {
        return unwrap(value.value, depth + 1);
    }
    const result = {};
    for (const [key, child] of Object.entries(value)) result[key] = unwrap(child, depth + 1);
    return result;
}

function firstValue(object, names) {
    if (!object || typeof object !== 'object') return undefined;
    for (const name of names) {
        if (object[name] !== undefined && object[name] !== null) return object[name];
        const match = Object.keys(object).find(key => key.toLowerCase() === name.toLowerCase());
        if (match && object[match] !== undefined && object[match] !== null) return object[match];
    }
    return undefined;
}

function normalizeEffect(entry) {
    if (typeof entry === 'string') return { id: entry, amplifier: null, duration: null };
    if (!entry || typeof entry !== 'object') return null;
    const id = firstValue(entry, ['id', 'effect', 'type', 'effect_id']);
    if (typeof id !== 'string' || !id.trim()) return null;
    const amplifier = firstValue(entry, ['amplifier', 'amp', 'level']);
    const duration = firstValue(entry, ['duration', 'duration_ticks']);
    return {
        id: id.replace(/^minecraft:/, ''),
        amplifier: Number.isFinite(Number(amplifier)) ? Number(amplifier) : null,
        duration: Number.isFinite(Number(duration)) ? Number(duration) : null
    };
}

function inspectPotionEffects(item) {
    if (!item || !/(?:potion)$/.test(String(item.name || ''))) {
        return { available: false, reason: 'The selected item is not identified as a potion.' };
    }

    const source = unwrap(item.potionData || item.nbt || item.components || null);
    if (!source || typeof source !== 'object') {
        return {
            available: false,
            potion: null,
            effects: [],
            confidence: 'unknown',
            safeToUse: false,
            reason: 'No potion NBT or component metadata is exposed by the installed client.'
        };
    }

    const queue = [source];
    const seen = new Set();
    let potion = null;
    const effects = [];
    let unknownEffects = 0;
    while (queue.length && seen.size < 500) {
        const current = queue.shift();
        if (!current || typeof current !== 'object' || seen.has(current)) continue;
        seen.add(current);

        const potionValue = firstValue(current, ['potion', 'Potion', 'potion_id']);
        if (!potion && typeof potionValue === 'string' && potionValue.trim()) {
            potion = potionValue.replace(/^minecraft:/, '');
        }

        const effectValue = firstValue(current, ['custom_potion_effects', 'custom_effects', 'CustomPotionEffects', 'effects', 'potion_effects']);
        if (Array.isArray(effectValue)) {
            for (const raw of effectValue) {
                const effect = normalizeEffect(raw);
                if (!effect) { unknownEffects++; continue; }
                if (!effects.some(existing => existing.id === effect.id &&
                    existing.amplifier === effect.amplifier && existing.duration === effect.duration)) {
                    effects.push(effect);
                }
            }
        }

        for (const value of Object.values(current)) {
            if (value && typeof value === 'object') queue.push(value);
        }
    }

    const available = Boolean(potion || effects.length);
    return {
        available,
        potion,
        effects,
        unknownEffects,
        confidence: available ? 'partial' : 'unknown',
        safeToUse: false,
        reason: available
            ? 'Potion metadata was found, but effect semantics and server-side behavior are not independently verified. Help Mode will not drink or throw it.'
            : 'Potion metadata was present, but no recognized potion identifier or effect list could be extracted. Help Mode will not use it.'
    };
}


const SAFE_POTION_EFFECTS = new Set(['instant_health', 'regeneration', 'speed', 'strength', 'fire_resistance', 'water_breathing', 'night_vision', 'invisibility', 'slow_falling', 'jump_boost']);

const SAFE_DRINKABLE_POTIONS = new Set([
    'healing', 'strong_healing',
    'regeneration', 'long_regeneration', 'strong_regeneration',
    'swiftness', 'long_swiftness', 'strong_swiftness',
    'strength', 'long_strength', 'strong_strength',
    'fire_resistance', 'long_fire_resistance',
    'water_breathing', 'long_water_breathing',
    'night_vision', 'long_night_vision',
    'invisibility', 'long_invisibility',
    'slow_falling', 'long_slow_falling',
    'leaping', 'long_leaping', 'strong_leaping'
]);

function inspectPotionForUse(item) {
    if (!item || item.name !== 'potion') {
        return { allowed: false, reason: 'Only ordinary drinkable potion items are eligible; splash and lingering potions are never thrown.' };
    }
    const metadata = inspectPotionEffects(item);
    if (!metadata.available || !metadata.potion || !SAFE_DRINKABLE_POTIONS.has(metadata.potion)) {
        return {
            allowed: false,
            metadata,
            reason: 'Potion identifier is unknown or not on the conservative beneficial-potion allowlist. It will not be used.'
        };
    }
    if ((metadata.unknownEffects || 0) > 0 ||
        (metadata.effects || []).some(effect => !SAFE_POTION_EFFECTS.has(effect.id))) {
        return {
            allowed: false,
            metadata,
            reason: 'Potion contains unknown or non-allowlisted custom effects. It will not be used.'
        };
    }
    return {
        allowed: true,
        potion: metadata.potion,
        metadata,
        reason: 'Recognized drinkable potion. Explicit task approval is still required.'
    };
}

async function useApprovedPotion(bot, slot, expectedPotion) {
    if (!bot?.inventory?.slots || typeof bot.equip !== 'function' || typeof bot.consume !== 'function') {
        return { ok: false, verified: false, reason: 'Potion equip/consume APIs are unavailable.' };
    }
    if (!Number.isInteger(slot) || slot < 9 || slot > 44) {
        return { ok: false, verified: false, reason: 'Potion slot must be a main-inventory or hotbar slot.' };
    }
    const item = bot.inventory.slots[slot];
    const assessment = inspectPotionForUse(item && {
        name: item.name,
        nbt: item.nbt,
        components: item.components,
        potionData: item.potionData
    });
    if (!assessment.allowed || assessment.potion !== expectedPotion) {
        return { ok: false, verified: false, reason: assessment.reason || 'The approved potion changed before execution.' };
    }
    if (['healing', 'strong_healing'].includes(assessment.potion) && (!Number.isFinite(bot.health) || Number(bot.health) >= 20)) {
        return { ok: false, verified: false, reason: 'Health is already full; refusing to waste a healing potion.' };
    }
    if (['regeneration', 'long_regeneration', 'strong_regeneration'].includes(assessment.potion) && (!Number.isFinite(bot.health) || Number(bot.health) >= 19)) {
        return { ok: false, verified: false, reason: 'Health is high enough that regeneration potion use is not justified.' };
    }
    const before = bot.inventory.slots.reduce((sum, entry) =>
        sum + (entry?.name === 'potion' ? Number(entry.count) || 0 : 0), 0);
    try {
        await bot.equip(item, 'hand');
        if (!bot.heldItem || bot.heldItem.name !== 'potion') {
            return { ok: false, verified: false, reason: 'The approved drinkable potion is not confirmed in the main hand.' };
        }
        await bot.consume();
    } catch (error) {
        return { ok: false, verified: false, reason: 'Potion consumption failed: ' + error.message };
    }
    const after = bot.inventory.slots.reduce((sum, entry) =>
        sum + (entry?.name === 'potion' ? Number(entry.count) || 0 : 0), 0);
    const verified = before - after === 1;
    return {
        ok: verified,
        verified,
        potion: assessment.potion,
        reason: verified
            ? 'Approved drinkable potion was consumed and the inventory decrease was verified.'
            : 'Consume call returned, but the exact potion inventory decrease could not be verified.'
    };
}

module.exports = { inspectPotionEffects, inspectPotionForUse, useApprovedPotion, SAFE_DRINKABLE_POTIONS };
