'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { findSafePath, getLookaheadWaypoint, advanceNavigationPathIndex, scanNearbyTerrain, getElevationAction } = require('../help/navigation');

class Vector {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
}

function makeBot({ blocked = [], hazards = [], plants = [], unknown = [] } = {}) {
    const set = (values, name, boundingBox) => new Map(values.map(([x, y, z]) =>
        [[x, y, z].join(','), { name, boundingBox }]));
    const blocks = new Map([
        ...set(blocked, 'stone', 'block'),
        ...set(hazards, 'water', 'empty'),
        ...plants.flatMap(({ name, positions }) => [...set(positions, name, 'empty')])
    ]);
    const unknownStates = new Set(unknown.map(([x, y, z]) => [x, y, z].join(',')));
    return {
        entity: { position: new Vector(0.5, 1, 0.5) },
        blockAt(position) {
            const key = [position.x, position.y, position.z].join(',');
            if (unknownStates.has(key)) return null;
            if (blocks.has(key)) return blocks.get(key);
            if (position.y === 0) return { name: 'stone', boundingBox: 'block' };
            return { name: 'air', boundingBox: 'empty' };
        }
    };
}

test('safe path finder returns a bounded route across known flat footing', () => {
    const result = findSafePath(makeBot(), { x: 5.5, y: 1, z: 0.5 });
    assert.equal(result.ok, true);
    assert.ok(result.path.length > 0);
    assert.ok(result.path.length <= 4);
});

test('safe path finder routes around a solid obstacle instead of walking through it', () => {
    const bot = makeBot({ blocked: [[1, 1, 0], [1, 2, 0]] });
    const result = findSafePath(bot, { x: 4.5, y: 1, z: 0.5 });
    assert.equal(result.ok, true);
    assert.ok(result.path.some(node => node.z !== 0));
});

test('safe path finder walks through non-solid grass and plants', () => {
    const bot = makeBot({ plants: [
        { name: 'short_grass', positions: [[1, 1, 0]] },
        { name: 'tall_grass', positions: [[2, 1, 0], [2, 2, 0]] },
        { name: 'fern', positions: [[3, 1, 0]] }
    ] });
    const result = findSafePath(bot, { x: 4.5, y: 1, z: 0.5 }, { goalRadius: 0.35, goalVerticalTolerance: 0.55 });
    assert.equal(result.ok, true);
    assert.deepEqual(result.path.map(node => node.x), [1, 2, 3, 4]);
    assert.ok(result.path.every(node => node.z === 0));
});

test('safe path finder supports precise adjacent work-position destinations', () => {
    const bot = makeBot();
    const result = findSafePath(bot, { x: 4.5, y: 1, z: 0.5 }, {
        maxDistance: 20, goalRadius: 0.35, goalVerticalTolerance: 0.55
    });
    assert.equal(result.ok, true);
    assert.equal(result.path.at(-1).x, 4);
});

test('safe path finder refuses hazards and unknown block states', () => {
    const hazard = makeBot({ hazards: [[1, 1, 0]] });
    const hazardResult = findSafePath(hazard, { x: 4.5, y: 1, z: 0.5 });
    assert.equal(hazardResult.ok, true);
    assert.ok(hazardResult.path.some(node => node.z !== 0));

    const unknown = makeBot({ unknown: [[0, 1, 0], [0, 2, 0]] });
    const unknownResult = findSafePath(unknown, { x: 4.5, y: 1, z: 0.5 });
    assert.equal(unknownResult.ok, false);
});


test('weighted A* reports bounded search work and a route cost', () => {
    const result = findSafePath(makeBot(), { x: 8.5, y: 1, z: 0.5 });
    assert.equal(result.ok, true);
    assert.ok(result.nodesVisited <= 600);
    assert.ok(result.totalCost >= result.path.length);
});

test('lookahead skips points only along a straight level segment', () => {
    const straight = [{ x: 1, y: 1, z: 0 }, { x: 2, y: 1, z: 0 }, { x: 3, y: 1, z: 0 }];
    assert.equal(getLookaheadWaypoint(straight, 0, 3), straight[2]);
    const corner = [...straight, { x: 3, y: 1, z: 1 }];
    assert.equal(getLookaheadWaypoint(corner, 0, 3), straight[2]);
    const stepped = [{ x: 1, y: 1, z: 0 }, { x: 2, y: 2, z: 0 }];
    assert.equal(getLookaheadWaypoint(stepped, 0, 2), stepped[0]);
});


test('lookahead steering advances past intermediate waypoints without overshooting the route', () => {
    const path = [{ x: 1, y: 1, z: 0 }, { x: 2, y: 1, z: 0 }, { x: 3, y: 1, z: 0 }];
    assert.equal(advanceNavigationPathIndex(path, 0, { x: 1.8, y: 1, z: 0.5 }), 2);
    assert.equal(advanceNavigationPathIndex(path, 1, { x: 2.4, y: 1, z: 0.5 }), 2);
    assert.equal(advanceNavigationPathIndex(path, 2, { x: 4.0, y: 1, z: 0.5 }), 3);
    const corner = [{ x: 1, y: 1, z: 0 }, { x: 2, y: 1, z: 0 }, { x: 2, y: 1, z: 1 }];
    assert.equal(advanceNavigationPathIndex(corner, 1, { x: 2.0, y: 1, z: 0.8 }), 1);
});

test('progress tracker triggers a short recovery only after sustained lack of movement', () => {
    const { createNavigationProgressTracker, observeNavigationProgress } = require('../help/navigation');
    const tracker = createNavigationProgressTracker();
    const position = { x: 0, y: 1, z: 0 };
    assert.equal(observeNavigationProgress(tracker, position, 1000).stuck, false);
    assert.equal(observeNavigationProgress(tracker, position, 3400).stuck, false);
    const recovery = observeNavigationProgress(tracker, position, 3600);
    assert.equal(recovery.recovering, true);
    assert.equal(recovery.recoverySide, -1);
    assert.equal(observeNavigationProgress(tracker, position, 3800).recovering, true);
    assert.equal(observeNavigationProgress(tracker, position, 4000).recovered, true);
});


test('recently unsafe waypoints are remembered with a short expiry', () => {
    const { rememberUnsafeWaypoint, findSafePath } = require('../help/navigation');
    const bot = makeBot();
    rememberUnsafeWaypoint(1, 1, 0, Date.now());
    const result = findSafePath(bot, { x: 4.5, y: 1, z: 0.5 });
    assert.equal(result.ok, true);
    assert.ok(result.path.some(node => node.z !== 0));
});


test('local terrain scan samples a bounded area and reports surfaces and hazards', () => {
    const bot = makeBot({ hazards: [[1, 1, 0]] });
    const cache = new Map();
    const read = (x, y, z) => {
        const key = [x, y, z].join(',');
        if (!cache.has(key)) cache.set(key, bot.blockAt(new Vector(x, y, z)));
        return cache.get(key);
    };
    const profile = scanNearbyTerrain(read, { x: 0, y: 1, z: 0 }, 2);
    assert.equal(profile.sampled, 25);
    assert.ok(profile.surfaces.stone > 0);
    assert.ok(profile.hazards > 0);
});

test('elevation directives jump up, descend without jumping, and ignore level ground', () => {
    assert.equal(getElevationAction(1, 2), 'jump');
    assert.equal(getElevationAction(2, 1), 'descend');
    assert.equal(getElevationAction(1, 1), 'none');
});
