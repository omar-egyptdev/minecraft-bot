'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveTransferTarget, isTransferConnectionFailure } = require('../transfer-routing');

test('uses the server-advertised transfer host and port by default', () => {
    assert.deepEqual(
        resolveTransferTarget({ host: 'backend.example.net', port: 25580 }),
        {
            host: 'backend.example.net',
            port: 25580,
            advertisedHost: 'backend.example.net',
            advertisedPort: 25580,
            overridden: false
        }
    );
});

test('supports an explicit transfer host override', () => {
    const target = resolveTransferTarget(
        { host: '10.0.0.5', port: 25580 },
        { host: 'reachable.example.net' }
    );
    assert.equal(target.host, 'reachable.example.net');
    assert.equal(target.port, 25580);
    assert.equal(target.overridden, true);
});

test('supports an explicit transfer port override', () => {
    const target = resolveTransferTarget(
        { host: 'backend.example.net', port: 25580 },
        { port: 25590 }
    );
    assert.equal(target.host, 'backend.example.net');
    assert.equal(target.port, 25590);
    assert.equal(target.overridden, true);
});

test('ignores invalid advertised and override ports safely', () => {
    const target = resolveTransferTarget(
        { host: 'backend.example.net', port: 0 },
        { port: 70000 }
    );
    assert.equal(target.port, 25565);
    assert.equal(target.advertisedPort, 25565);
});

test('recognizes network failures that make a transfer endpoint unreachable', () => {
    for (const code of ['ETIMEDOUT', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'EADDRNOTAVAIL']) {
        assert.equal(isTransferConnectionFailure({ code }), true);
    }
    assert.equal(isTransferConnectionFailure({ code: 'ECONNRESET' }), false);
    assert.equal(isTransferConnectionFailure(new Error('timeout')), false);
});
