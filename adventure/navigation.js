'use strict';

const { findSafePath, isWalkable } = require('../help/navigation');

function targetKey(target) {
    if (!target || !target.position) return '';
    const p = target.position;
    return [target.kind || 'resource', target.block || '', p.x, p.y, p.z].join(':');
}

/**
 * Choose a safe adjacent work tile and route to it. Resource blocks themselves
 * are never path destinations: the bot must stand beside them on known footing.
 */
function planResourceApproach(bot, targets = [], options = {}) {
    if (!bot?.entity?.position || !Array.isArray(targets) || !targets.length) {
        return { ok: false, path: [], reason: 'No visible resource target is available.' };
    }

    const maxDistance = Number.isFinite(options.maxDistance)
        ? Math.max(1, Math.min(20, options.maxDistance))
        : 20;
    const maxNodes = Number.isInteger(options.maxNodes)
        ? Math.max(1, Math.min(600, options.maxNodes))
        : 600;
    const candidates = [];

    for (const target of targets) {
        if (!target || !target.position || !Array.isArray(target.standPositions)) continue;
        for (const stand of target.standPositions) {
            if (!stand || ![stand.x, stand.y, stand.z].every(Number.isFinite)) continue;
            let path;
            try {
                path = findSafePath(bot, {
                    x: Math.floor(stand.x) + 0.5,
                    y: Math.floor(stand.y),
                    z: Math.floor(stand.z) + 0.5
                }, {
                    maxDistance,
                    maxNodes,
                    goalRadius: 0.35,
                    goalVerticalTolerance: 0.55
                });
            } catch {
                continue;
            }
            if (!path.ok) continue;
            candidates.push({
                target,
                targetKey: targetKey(target),
                standPosition: { x: stand.x, y: stand.y, z: stand.z },
                path: path.path,
                nodesVisited: path.nodesVisited || 0,
                distance: path.path.length
            });
        }
    }

    candidates.sort((a, b) => a.distance - b.distance ||
        (a.target.distance || 0) - (b.target.distance || 0));
    if (!candidates.length) {
        return {
            ok: false,
            path: [],
            reason: 'No safe route to an adjacent work position was found within 20 blocks.'
        };
    }
    const best = candidates[0];
    return { ok: true, ...best, arrived: best.path.length === 0 };
}

function validateAdventureWaypoint(bot, waypoint) {
    if (!waypoint || ![waypoint.x, waypoint.y, waypoint.z].every(Number.isFinite)) return false;
    try {
        return isWalkable(bot, waypoint.x, waypoint.y, waypoint.z);
    } catch {
        return false;
    }
}

module.exports = { targetKey, planResourceApproach, validateAdventureWaypoint };
