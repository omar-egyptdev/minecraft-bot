'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    clampRadius,
    createExplorationState,
    startExploration,
    planExplorationTarget,
    markExplorationVisited,
    markExplorationFailed,
    resetExploration,
    explorationStatus
} = require('../adventure/exploration');

class Vector {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
}

function makeBot({ blocked = [] } = {}) {
    const blockedSet = new Set(blocked.map(point => point.join(',')));
    return {
        entity: { position: new Vector(0.5, 1, 0.5) },
        blockAt(position) {
            const key = [position.x, position.y, position.z].join(',');
            if (blockedSet.has(key)) return { name: 'lava', boundingBox: 'empty' };
            if (position.y === 0) return { name: 'stone', boundingBox: 'block' };
            return { name: 'air', boundingBox: 'empty' };
        }
    };
}

test('exploration radius is clamped to a light, bounded range', () => {
    assert.equal(clampRadius(1000), 20);
    assert.equal(clampRadius(1), 8);
    assert.equal(clampRadius(undefined), 16);
});

test('exploration starts from a fixed anchor and plans only safe reachable waypoints', () => {
    const state = createExplorationState();
    assert.equal(startExploration(state, { x: 0.5, y: 1, z: 0.5 }, 16), true);
    const result = planExplorationTarget(makeBot(), state, { maxDistance: 20, maxNodes: 600 });
    assert.equal(result.ok, true);
    assert.equal(result.target.kind, 'exploration');
    assert.ok(Math.hypot(
        result.target.position.x - state.anchor.x,
        result.target.position.z - state.anchor.z
    ) <= 16);
    assert.ok(result.target.path.every(point =>
        Math.hypot(point.x - state.anchor.x, point.z - state.anchor.z) <= 16));
});

test('an active waypoint is reused until it is completed or failed', () => {
    const state = createExplorationState();
    startExploration(state, { x: 0, y: 1, z: 0 }, 16);
    const bot = makeBot();
    const first = planExplorationTarget(bot, state);
    const second = planExplorationTarget(bot, state);
    assert.equal(second.reused, true);
    assert.equal(second.target.key, first.target.key);
    markExplorationVisited(state, first.target);
    assert.equal(state.activeTarget, null);
    assert.equal(state.visited.length, 1);
});

test('failed waypoints are not selected again', () => {
    const state = createExplorationState();
    startExploration(state, { x: 0, y: 1, z: 0 }, 16);
    const first = planExplorationTarget(makeBot(), state);
    markExplorationFailed(state, first.target);
    assert.equal(state.failed.includes(first.target.key), true);
    assert.equal(state.activeTarget, null);
});

test('exploration requires a valid anchor and resets cleanly', () => {
    const state = createExplorationState();
    assert.equal(planExplorationTarget(makeBot(), state).ok, false);
    startExploration(state, { x: 2, y: 1, z: 3 }, 12);
    assert.equal(explorationStatus(state).active, true);
    resetExploration(state);
    assert.equal(explorationStatus(state).active, false);
    assert.equal(state.visited.length, 0);
});

test('recent waypoints from earlier journey legs are excluded at every elevation', () => {
    const state = createExplorationState();
    startExploration(state, { x: 0, y: 1, z: 0 }, 16);
    const firstSpot = { x: 6, y: 1, z: 0 };
    const result = planExplorationTarget(makeBot(), state, {
        avoidPositions: [
            firstSpot,
            { x: 6, y: 2, z: 0 },
            { x: 6, y: 0, z: 0 },
            { x: 6, y: 3, z: 0 },
            { x: 6, y: -1, z: 0 }
        ]
    });
    assert.equal(result.ok, true);
    assert.notEqual(result.target.position.x + ',' + result.target.position.z, '6,0');
});

test('the survey uses its full configured radius instead of stopping at twelve blocks', () => {
    const state = createExplorationState();
    startExploration(state, { x: 0.5, y: 1, z: 0.5 }, 20);
    const nearbyOffsets = [
        [6, 0], [-6, 0], [0, 6], [0, -6],
        [8, 8], [8, -8], [-8, 8], [-8, -8],
        [3, 0], [-3, 0], [0, 3], [0, -3],
        [12, 0], [-12, 0], [0, 12], [0, -12]
    ];
    const result = planExplorationTarget(makeBot(), state, {
        maxDistance: 20,
        maxNodes: 600,
        avoidPositions: nearbyOffsets.map(([x, z]) => ({ x, y: 1, z }))
    });
    assert.equal(result.ok, true);
    assert.ok(Math.hypot(result.target.position.x, result.target.position.z) > 12);
    assert.ok(Math.hypot(result.target.position.x, result.target.position.z) <= 20);
});

test('an unreachable candidate does not prevent trying later safe candidates', () => {
    const state = createExplorationState();
    startExploration(state, { x: 0.5, y: 1, z: 0.5 }, 16);
    const wallBot = makeBot();
    const originalBlockAt = wallBot.blockAt;
    wallBot.blockAt = position => {
        if (position.x === 1 && position.y >= 1 && position.y <= 2 && Math.abs(position.z) <= 20) {
            return { name: 'stone', boundingBox: 'block' };
        }
        return originalBlockAt(position);
    };
    const result = planExplorationTarget(wallBot, state, { maxDistance: 20, maxNodes: 600 });
    assert.equal(result.ok, true);
    assert.ok(result.target.position.x < 0, 'planner should continue past the unreachable eastern candidate');
    assert.ok(state.failed.includes('6,1,0'));
});


test('when the local survey is exhausted, recovery pass can find a reachable higher terrace', () => {
    const state = createExplorationState();
    startExploration(state, { x: 0.5, y: 1, z: 0.5 }, 16);
    const bot = makeBot();
    bot.blockAt = position => {
        // Keep the starting tile safe, then provide only one narrow staircase
        // and its upper terrace. Other candidate columns have no supporting floor.
        const x = Math.floor(position.x);
        const z = Math.floor(position.z);
        const floorY = x === 0 && z === 0 ? 0
            : (z === 0 && x >= 1 && x <= 6 ? x : null);
        if (floorY === null) return { name: 'air', boundingBox: 'empty' };
        if (position.y === floorY) return { name: 'stone', boundingBox: 'block' };
        if (position.y > floorY) return { name: 'air', boundingBox: 'empty' };
        return { name: 'stone', boundingBox: 'block' };
    };
    const result = planExplorationTarget(bot, state, { maxDistance: 20, maxNodes: 600 });
    assert.equal(result.ok, true);
    assert.equal(result.recoveryElevation, true);
    assert.equal(result.target.position.x, 6);
    assert.equal(result.target.position.y, 7);
    assert.ok(result.target.path.every(point =>
        Math.hypot(point.x - state.anchor.x, point.z - state.anchor.z) <= state.radius));
});
