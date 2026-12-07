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
                if (effect && !effects.some(existing => existing.id === effect.id &&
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
        confidence: available ? 'partial' : 'unknown',
        safeToUse: false,
        reason: available
            ? 'Potion metadata was found, but effect semantics and server-side behavior are not independently verified. Help Mode will not drink or throw it.'
            : 'Potion metadata was present, but no recognized potion identifier or effect list could be extracted. Help Mode will not use it.'
    };
}

module.exports = { inspectPotionEffects };
