'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createWorldSnapshot, nearbyEntities } = require('../help/worldAwareness');

test('world snapshot reports nearby players and mobs ordered by distance', () => {
    const bot = {
        entity: { position: { x: 0, y: 64, z: 0 } },
        entities: {
            1: { type: 'player', username: 'Alex', position: { x: 3, y: 64, z: 4 } },
            2: { type: 'mob', name: 'zombie', position: { x: 8, y: 64, z: 0 } },
            3: { type: 'mob', name: 'cow', position: { x: 40, y: 64, z: 0 } }
        },
        registry: { blocksByName: {} },
        findBlocks: () => []
    };
    const result = createWorldSnapshot(bot, { maxDistance: 16 });
    assert.equal(result.available, true);
    assert.equal(result.nearbyEntities.length, 2);
    assert.equal(result.nearbyEntities[0].name, 'Alex');
    assert.equal(result.nearbyEntities[0].distance, 5);
    assert.equal(result.nearbyEntities[1].name, 'zombie');
});

test('nearby block scan is bounded and returns known block names', () => {
    const bot = {
        entity: { position: { x: 0, y: 64, z: 0 } },
        entities: {},
        registry: { blocksByName: { crafting_table: { id: 58 }, chest: { id: 54 } } },
        findBlocks(options) {
            assert.equal(options.maxDistance, 12);
            assert.ok(Array.isArray(options.matching));
            return options.matching.includes(58)
                ? [{ x: 2, y: 64, z: 0 }]
                : (options.matching.includes(54) ? [{ x: 4, y: 64, z: 0 }] : []);
        },
        blockAt(position) {
            if (position.x === 2) return { name: 'crafting_table' };
            if (position.x === 4) return { name: 'chest' };
            return null;
        }
    };
    const result = createWorldSnapshot(bot, { maxDistance: 12, countPerGroup: 1 });
    assert.equal(result.nearbyBlocks.workstations[0].name, 'crafting_table');
    assert.equal(result.nearbyBlocks.storage[0].name, 'chest');
    assert.match(result.note, /not a full world map/);
});

test('world scan handles missing bot and missing block search API', () => {
    assert.equal(createWorldSnapshot(null).available, false);
    const bot = { entity: { position: { x: 1, y: 2, z: 3 } }, entities: {} };
    const result = createWorldSnapshot(bot);
    assert.equal(result.available, true);
    assert.deepEqual(result.nearbyBlocks, {});
});

test('nearbyEntities returns an empty list when bot has no position', () => {
    assert.deepEqual(nearbyEntities({}, 16), []);
});
