'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { planResourceApproach, validateAdventureWaypoint } = require('../adventure/navigation');

class Vector {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
}

function makeBot({ hazards = [], unknown = [] } = {}) {
    const hazardSet = new Set(hazards.map(p => p.join(',')));
    const unknownSet = new Set(unknown.map(p => p.join(',')));
    return {
        entity: { position: new Vector(0.5, 1, 0.5) },
        blockAt(pos) {
            const key = [pos.x, pos.y, pos.z].join(',');
            if (unknownSet.has(key)) return null;
            if (hazardSet.has(key)) return { name: 'lava', boundingBox: 'empty' };
            if (pos.y === 0) return { name: 'stone', boundingBox: 'block' };
            return { name: 'air', boundingBox: 'empty' };
        }
    };
}

test('resource approach routes to a safe adjacent tile, not the resource block', () => {
    const bot = makeBot();
    const target = {
        kind: 'wood', block: 'oak_log',
        position: { x: 5, y: 1, z: 0 }, distance: 5,
        standPositions: [{ x: 4, y: 1, z: 0 }]
    };
    const route = planResourceApproach(bot, [target]);
    assert.equal(route.ok, true);
    assert.equal(route.targetKey, 'wood:oak_log:5:1:0');
    assert.deepEqual(route.standPosition, { x: 4, y: 1, z: 0 });
    assert.ok(route.path.length > 0);
    assert.notDeepEqual(route.path.at(-1), target.position);
});

test('resource approach refuses targets without safe routes', () => {
    const bot = makeBot({ hazards: [[1, 1, 0], [0, 1, 1], [0, 1, -1], [-1, 1, 0]] });
    const target = {
        kind: 'food', block: 'wheat',
        position: { x: 2, y: 1, z: 0 }, distance: 2,
        standPositions: [{ x: 1, y: 1, z: 0 }]
    };
    const route = planResourceApproach(bot, [target]);
    assert.equal(route.ok, false);
});

test('resource approach clamps route distance and node budgets', () => {
    const bot = makeBot();
    const target = {
        kind: 'wood', block: 'oak_log',
        position: { x: 5, y: 1, z: 0 }, distance: 5,
        standPositions: [{ x: 4, y: 1, z: 0 }]
    };
    const route = planResourceApproach(bot, [target], { maxDistance: 1000, maxNodes: 10000 });
    assert.equal(route.ok, true);
    assert.ok(route.nodesVisited <= 600);
});

test('waypoint validation rejects unknown footing', () => {
    const bot = makeBot({ unknown: [[1, 1, 0]] });
    assert.equal(validateAdventureWaypoint(bot, { x: 1, y: 1, z: 0 }), false);
});
