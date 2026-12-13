'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { enableTransferHandshake } = require('../transfer-handshake');

test('marks the first set_protocol packet as a transfer handshake', () => {
    const calls = [];
    const client = {
        write(name, params) {
            calls.push({ name, params, receiver: this });
            return 'sent';
        }
    };
    const originalParams = { protocolVersion: 777, serverHost: 'example.test', serverPort: 33836, nextState: 2 };

    enableTransferHandshake(client);
    const result = client.write('set_protocol', originalParams);

    assert.equal(result, 'sent');
    assert.equal(calls[0].params.nextState, 3);
    assert.equal(originalParams.nextState, 2);
    assert.equal(calls[0].receiver, client);
});

test('does not alter non-handshake packets or later protocol packets', () => {
    const calls = [];
    const client = {
        write(name, params) {
            calls.push({ name, params });
        }
    };

    enableTransferHandshake(client);
    client.write('login_start', { username: 'Bot' });
    client.write('set_protocol', { nextState: 2 });
    client.write('set_protocol', { nextState: 2 });

    assert.deepEqual(calls, [
        { name: 'login_start', params: { username: 'Bot' } },
        { name: 'set_protocol', params: { nextState: 3 } },
        { name: 'set_protocol', params: { nextState: 2 } }
    ]);
});

test('can restore the original protocol writer', () => {
    const client = { write() {} };
    const originalWrite = client.write;
    const restore = enableTransferHandshake(client);

    assert.notEqual(client.write, originalWrite);
    restore();
    assert.equal(client.write, originalWrite);
});
