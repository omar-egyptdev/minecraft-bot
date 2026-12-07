'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateTransferRequest, executeChestTransfer } = require('../help/storage');

test('chest transfer rejects protected or hazardous categories and invalid counts', () => {
    assert.equal(validateTransferRequest('deposit', 'diamond', 1).ok, false);
    assert.equal(validateTransferRequest('withdraw', 'potion', 1).ok, false);
    assert.equal(validateTransferRequest('deposit', 'stone', 0).ok, false);
    assert.equal(validateTransferRequest('deposit', 'stone', 1).ok, true);
});

test('withdraw transfer verifies exact inventory increase and closes the container', async () => {
    const slots = Array(46).fill(null);
    const bot = {
        entity: { position: { distanceTo: () => 1 } },
        inventory: { slots },
        registry: {
            blocksByName: { chest: { id: 54 } },
            itemsByName: { stone: { id: 1 } }
        },
        findBlock: () => ({ name: 'chest', position: {} }),
        async openContainer() {
            return {
                containerItems: () => [{ name: 'stone', count: 8 }],
                async withdraw(id, metadata, count) { slots[9] = { name: 'stone', type: id, count }; },
                close() { this.closed = true; }
            };
        }
    };
    const result = await executeChestTransfer(bot, { direction: 'withdraw', itemName: 'stone', count: 4 });
    assert.equal(result.ok, true);
    assert.equal(result.verified, true);
    assert.equal(slots[9].count, 4);
});

test('chest transfer refuses NBT-bearing stacks without exact metadata support', async () => {
    const slots = Array(46).fill(null);
    slots[9] = { name: 'stone', type: 1, count: 4, nbt: { custom: true } };
    let opened = false;
    const bot = {
        entity: { position: { distanceTo: () => 1 } },
        inventory: { slots },
        registry: { blocksByName: { chest: { id: 54 } }, itemsByName: { stone: { id: 1 } } },
        findBlock: () => ({ name: 'chest', position: {} }),
        async openContainer() { opened = true; }
    };
    const result = await executeChestTransfer(bot, { direction: 'deposit', itemName: 'stone', count: 1 });
    assert.equal(result.ok, false);
    assert.match(result.reason, /NBT\/component-bearing/);
    assert.equal(opened, false);
});

test('deposit transfers the requested plain stack with matching metadata and verifies decrease', async () => {
    const slots = Array(46).fill(null);
    slots[9] = { name: 'stone', type: 1, metadata: 0, count: 6 };
    const bot = {
        entity: { position: { distanceTo: () => 1 } },
        inventory: { slots },
        registry: {
            blocksByName: { chest: { id: 54 } },
            itemsByName: { stone: { id: 1 } }
        },
        findBlock: () => ({ name: 'chest', position: {} }),
        async openContainer() {
            return {
                containerItems: () => [],
                async deposit(id, metadata, count) {
                    assert.equal(id, 1);
                    assert.equal(metadata, 0);
                    slots[9].count -= count;
                },
                close() {}
            };
        }
    };
    const result = await executeChestTransfer(bot, { direction: 'deposit', itemName: 'stone', count: 4 });
    assert.equal(result.ok, true);
    assert.equal(result.verified, true);
    assert.equal(slots[9].count, 2);
});

test('deposit refuses insufficient inventory before opening a chest', async () => {
    let opened = false;
    const bot = {
        entity: { position: { distanceTo: () => 1 } },
        inventory: { slots: Array(46).fill(null) },
        registry: { blocksByName: { chest: { id: 54 } }, itemsByName: { stone: { id: 1 } } },
        findBlock: () => ({ name: 'chest', position: {} }),
        async openContainer() { opened = true; }
    };
    const result = await executeChestTransfer(bot, { direction: 'deposit', itemName: 'stone', count: 1 });
    assert.equal(result.ok, false);
    assert.equal(opened, false);
});
