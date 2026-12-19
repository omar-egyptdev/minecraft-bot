'use strict';

const DEFAULT_MAX_RECORDS = 64;
const MAX_RECORDS_LIMIT = 128;
const DEFAULT_STALE_AFTER_MS = 30 * 60 * 1000;
const DEFAULT_DEPLETED_COOLDOWN_MS = 5 * 60 * 1000;

function resourceKey(target) {
    if (!target?.position || !['wood', 'food', 'mining'].includes(target.kind) ||
        ![target.position.x, target.position.y, target.position.z].every(Number.isFinite) ||
        typeof target.block !== 'string') return null;
    return `${target.kind}:${target.block}:${target.position.x}:${target.position.y}:${target.position.z}`;
}

function createWorldMemory(options = {}) {
    const maxRecords = Number.isInteger(options.maxRecords)
        ? Math.max(8, Math.min(MAX_RECORDS_LIMIT, options.maxRecords))
        : DEFAULT_MAX_RECORDS;
    const staleAfterMs = Number.isFinite(options.staleAfterMs)
        ? Math.max(60_000, Math.min(24 * 60 * 60 * 1000, options.staleAfterMs))
        : DEFAULT_STALE_AFTER_MS;
    const depletedCooldownMs = Number.isFinite(options.depletedCooldownMs)
        ? Math.max(10_000, Math.min(60 * 60 * 1000, options.depletedCooldownMs))
        : DEFAULT_DEPLETED_COOLDOWN_MS;
    return { records: new Map(), maxRecords, staleAfterMs, depletedCooldownMs };
}

function pruneWorldMemory(memory, now = Date.now()) {
    if (!memory?.records || !(memory.records instanceof Map)) return 0;
    let removed = 0;
    for (const [key, record] of memory.records) {
        if (now - record.lastSeenAt > memory.staleAfterMs) {
            memory.records.delete(key);
            removed++;
        }
    }
    while (memory.records.size > memory.maxRecords) {
        const oldest = [...memory.records.entries()]
            .sort((a, b) => a[1].lastSeenAt - b[1].lastSeenAt)[0];
        if (!oldest) break;
        memory.records.delete(oldest[0]);
        removed++;
    }
    return removed;
}

function updateWorldMemory(memory, scan, now = Date.now()) {
    if (!memory?.records || !scan || scan.available !== true) return scan;
    pruneWorldMemory(memory, now);
    const discovered = [...(scan.wood || []), ...(scan.food || []), ...(scan.mining || [])];
    for (const target of discovered) {
        const key = resourceKey(target);
        if (!key) continue;
        const previous = memory.records.get(key);
        const expiredDepletion = previous?.status === 'depleted' &&
            now - previous.depletedAt >= memory.depletedCooldownMs;
        memory.records.set(key, {
            key,
            kind: target.kind,
            block: target.block,
            position: { ...target.position },
            firstSeenAt: previous?.firstSeenAt ?? now,
            lastSeenAt: now,
            seenCount: (previous?.seenCount || 0) + 1,
            status: !previous || expiredDepletion ? 'available' : previous.status,
            depletedAt: expiredDepletion ? null : (previous?.depletedAt ?? null),
            lastOutcome: expiredDepletion ? null : (previous?.lastOutcome ?? null)
        });
    }

    pruneWorldMemory(memory, now);

    const available = targets => (targets || [])
        .filter(target => {
            const record = memory.records.get(resourceKey(target));
            return !record || record.status !== 'depleted' ||
                now - record.depletedAt >= memory.depletedCooldownMs;
        })
        .sort((a, b) => {
            const aRecord = memory.records.get(resourceKey(a));
            const bRecord = memory.records.get(resourceKey(b));
            const aSeen = aRecord?.lastSeenAt ?? 0;
            const bSeen = bRecord?.lastSeenAt ?? 0;
            return aSeen - bSeen || a.distance - b.distance;
        });

    const wood = available(scan.wood);
    const food = available(scan.food);
    const mining = available(scan.mining);
    return {
        ...scan,
        wood,
        food,
        mining,
        counts: { wood: wood.length, food: food.length, mining: mining.length },
        memory: worldMemoryStatus(memory, now)
    };
}

function recordResourceOutcome(memory, target, result, now = Date.now()) {
    const key = resourceKey(target);
    if (!key || !memory?.records) return false;
    const record = memory.records.get(key);
    if (!record) return false;
    const reason = String(result?.reason || '');
    const confirmedUnavailable = result?.verified === true ||
        /changed|no longer (?:mature|diggable|visible)|rescan required/i.test(reason);
    if (!confirmedUnavailable) {
        record.lastOutcome = result?.verified === false ? 'unverified' : 'attempted';
        return false;
    }
    record.status = 'depleted';
    record.depletedAt = now;
    record.lastOutcome = result?.verified === true ? 'collected' : 'resource_changed';
    return true;
}

function worldMemoryStatus(memory, now = Date.now()) {
    if (!memory?.records) return { records: 0, available: 0, depleted: 0, maxRecords: DEFAULT_MAX_RECORDS };
    pruneWorldMemory(memory, now);
    let depleted = 0;
    for (const record of memory.records.values()) {
        if (record.status === 'depleted' && now - record.depletedAt < memory.depletedCooldownMs) depleted++;
    }
    return {
        records: memory.records.size,
        available: memory.records.size - depleted,
        depleted,
        maxRecords: memory.maxRecords
    };
}

function resetWorldMemory(memory) {
    if (memory?.records instanceof Map) memory.records.clear();
}

module.exports = {
    DEFAULT_MAX_RECORDS,
    DEFAULT_STALE_AFTER_MS,
    DEFAULT_DEPLETED_COOLDOWN_MS,
    resourceKey,
    createWorldMemory,
    pruneWorldMemory,
    updateWorldMemory,
    recordResourceOutcome,
    worldMemoryStatus,
    resetWorldMemory
};
