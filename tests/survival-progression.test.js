'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { planSurvivalResourceNeed } = require('../adventure/survival');
const { planSmelting } = require('../adventure/smelting');
const { ORE_TOOL_RANK, scanMiningResources } = require('../adventure/resources');

function makeBot(items = [], options = {}) {
    const slots = Array(46).fill(null);
    items.forEach((item, index) => { slots[9 + index] = { name: item, count: 16, type: 100 + index }; });
    const position = { x: 0, y: 64, z: 0, constructor: null };
    class Vec {
        constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
        offset(x,y,z) { return new Vec(this.x+x,this.y+y,this.z+z); }
        distanceTo(other) { return Math.hypot(this.x-other.x,this.y-other.y,this.z-other.z); }
    }
    position.constructor = Vec;
    return {
        entity: { position },
        inventory: { slots },
        food: options.food ?? 20,
        registry: { blocksByName: { furnace: { id: 42 } } },
        findBlock: () => options.furnace ? { name: 'furnace', position: new Vec(1,64,0) } : null,
        findBlocks: () => [],
        openFurnace: async () => ({}),
        blockAt: () => null,
        ...options.overrides
    };
}

test('survival planner gathers starter wood before crafting progression', () => {
    const bot = makeBot([]);
    const tree = { kind: 'wood', block: 'oak_log', distance: 4, standPositions: [] };
    const plan = planSurvivalResourceNeed(bot, { wood: [tree] });
    assert.equal(plan.action, 'gather');
    assert.equal(plan.kind, 'wood');
    assert.equal(plan.targets[0], tree);
});

test('wooden pickaxe is used for exposed stone and coal progression', () => {
    const bot = makeBot(['oak_planks', 'wooden_pickaxe']);
    const stone = { kind: 'mining', block: 'stone', distance: 3, requiredPickaxeRank: 0.5 };
    const plan = planSurvivalResourceNeed(bot, { mining: [stone] });
    assert.equal(plan.action, 'gather');
    assert.equal(plan.kind, 'mining');
    assert.equal(plan.targets[0], stone);
});

test('stone pickaxe progression selects exposed iron ore after furnace materials exist', () => {
    const bot = makeBot(['oak_planks', 'stone_pickaxe', 'cobblestone', 'coal'], { furnace: true });
    const iron = { kind: 'mining', block: 'iron_ore', distance: 5, requiredPickaxeRank: 1 };
    const plan = planSurvivalResourceNeed(bot, { mining: [iron] });
    assert.equal(plan.action, 'gather');
    assert.equal(plan.targets[0], iron);
});

test('iron pickaxe progression selects exposed diamond ore', () => {
    const bot = makeBot(['oak_planks', 'iron_pickaxe', 'cobblestone', 'iron_ingot'], { furnace: true });
    const diamond = { kind: 'mining', block: 'diamond_ore', distance: 7, requiredPickaxeRank: 2 };
    const plan = planSurvivalResourceNeed(bot, { mining: [diamond] });
    assert.equal(plan.action, 'gather');
    assert.equal(plan.targets[0], diamond);
});

test('low food reserve takes priority over mining', () => {
    const bot = makeBot(['oak_planks', 'wooden_pickaxe'], { food: 7 });
    const crop = { kind: 'food', block: 'carrots', distance: 2, standPositions: [] };
    const stone = { kind: 'mining', block: 'stone', distance: 1, standPositions: [] };
    const plan = planSurvivalResourceNeed(bot, { food: [crop], mining: [stone] });
    assert.equal(plan.kind, 'food');
    assert.equal(plan.targets[0], crop);
});

test('ore mining tiers prevent wooden pickaxes from mining iron and diamond', () => {
    assert.equal(ORE_TOOL_RANK.coal_ore, 0.5);
    assert.equal(ORE_TOOL_RANK.iron_ore, 1);
    assert.equal(ORE_TOOL_RANK.diamond_ore, 2);
});

test('smelting planner prepares raw iron with a nearby furnace and available fuel', () => {
    const bot = makeBot(['raw_iron', 'coal'], { furnace: true });
    const plan = planSmelting(bot);
    assert.equal(plan.actionable, true);
    assert.equal(plan.inputName, 'raw_iron');
    assert.equal(plan.fuelName, 'coal');
});

test('smelting planner asks for fuel instead of starting an unfueled batch', () => {
    const bot = makeBot(['raw_iron'], { furnace: true });
    const plan = planSmelting(bot);
    assert.equal(plan.actionable, true);
    assert.equal(plan.needsFuel, true);
});

test('smelting planner can revisit a furnace to collect completed output', () => {
    const bot = makeBot([], { furnace: true });
    const plan = planSmelting(bot);
    assert.equal(plan.actionable, true);
    assert.equal(plan.inputName, null);
});

test('mining scanner is exposed through the adventure resource module', () => {
    assert.equal(typeof scanMiningResources, 'function');
});

test('mining refuses diamond ore when the inventory has no iron-tier pickaxe', async () => {
    const { gatherAdventureResource } = require('../adventure/gathering');
    const slots = Array(46).fill(null);
    slots[9] = { name: 'stone_pickaxe', count: 1, type: 1 };
    let digs = 0;
    class Vec { constructor(x,y,z){this.x=x;this.y=y;this.z=z;} }
    const bot = {
        entity: { position: new Vec(0,64,0) },
        inventory: { slots },
        blockAt: pos => pos.x === 1 && pos.y === 64 && pos.z === 0 ? ({ name: 'diamond_ore', diggable: true }) : ({ name: 'air', diggable: true }),
        equip: async item => { bot.heldItem = item; },
        dig: async () => { digs++; },
        setQuickBarSlot: () => {}
    };
    const result = await gatherAdventureResource(bot, {
        kind: 'mining', block: 'diamond_ore', position: { x: 1, y: 64, z: 0 }
    });
    assert.equal(result.verified, false);
    assert.equal(digs, 0);
    assert.match(result.reason, /pickaxe of tier/);
});

test('mining verifies an iron ore drop after equipping a stone pickaxe', async () => {
    const { gatherAdventureResource } = require('../adventure/gathering');
    const slots = Array(46).fill(null);
    slots[9] = { name: 'stone_pickaxe', count: 1, type: 1 };
    class Vec { constructor(x,y,z){this.x=x;this.y=y;this.z=z;} }
    const bot = {
        entity: { position: new Vec(0,64,0) },
        inventory: { slots },
        blockAt: pos => pos.x === 1 && pos.y === 64 && pos.z === 0 ? ({ name: 'iron_ore', diggable: true }) : ({ name: 'air', diggable: true }),
        equip: async item => { bot.heldItem = item; },
        dig: async () => { slots[10] = { name: 'raw_iron', count: 1, type: 2 }; },
        setQuickBarSlot: () => {}
    };
    const result = await gatherAdventureResource(bot, {
        kind: 'mining', block: 'iron_ore', position: { x: 1, y: 64, z: 0 }
    });
    assert.equal(result.verified, true);
    assert.equal(result.drop, 'raw_iron');
});


test('mining allows diamond ore with an iron pickaxe and verifies the diamond drop', async () => {
    const { gatherAdventureResource } = require('../adventure/gathering');
    const slots = Array(46).fill(null);
    slots[9] = { name: 'iron_pickaxe', count: 1, type: 1 };
    class Vec { constructor(x,y,z){this.x=x;this.y=y;this.z=z;} }
    const bot = {
        entity: { position: new Vec(0,64,0) },
        inventory: { slots },
        blockAt: pos => pos.x === 1 && pos.y === 64 && pos.z === 0 ? ({ name: 'diamond_ore', diggable: true }) : ({ name: 'air', diggable: true }),
        equip: async item => { bot.heldItem = item; },
        dig: async () => { slots[10] = { name: 'diamond', count: 1, type: 2 }; },
        setQuickBarSlot: () => {}
    };
    const result = await gatherAdventureResource(bot, {
        kind: 'mining', block: 'diamond_ore', position: { x: 1, y: 64, z: 0 }
    });
    assert.equal(result.verified, true);
    assert.equal(result.drop, 'diamond');
});


test('smelting batch size respects the amount of fuel available', () => {
    const { fuelCapacity } = require('../adventure/smelting');
    assert.equal(fuelCapacity('coal'), 8);
    assert.equal(fuelCapacity('blaze_rod'), 12);
    assert.equal(fuelCapacity('oak_planks'), 1);
    const bot = makeBot(['raw_iron', 'oak_planks'], { furnace: true });
    const plan = planSmelting(bot);
    assert.equal(plan.count, 1);
});


test('exposed mining accepts safe cave-air faces but rejects fluid and nearby mobs', () => {
    const { exposedMiningBlock } = require('../adventure/resources');
    class Vec { constructor(x,y,z){this.x=x;this.y=y;this.z=z;} }
    const target = { x: 2, y: 64, z: 2 };
    const makeExposureBot = (adjacentName, entities = {}) => ({
        entity: { position: new Vec(0,64,0) },
        entities,
        blockAt: position => position.x === 3 && position.y === 64 && position.z === 2
            ? ({ name: adjacentName }) : ({ name: 'stone' })
    });
    assert.equal(exposedMiningBlock(makeExposureBot('cave_air'), target), true);
    assert.equal(exposedMiningBlock(makeExposureBot('water'), target), false);
    assert.equal(exposedMiningBlock(makeExposureBot('air', {
        zombie: { type: 'mob', position: new Vec(3,64,2) }
    }), target), false);
});
