'use strict';

function resolveTransferTarget(packet = {}, overrides = {}) {
    const advertisedHost = String(packet.host || '').trim();
    const parsedPort = Number(packet.port);
    const advertisedPort = Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535
        ? parsedPort
        : 25565;

    const overrideHost = String(overrides.host || '').trim();
    const overridePort = Number(overrides.port);
    const host = overrideHost || advertisedHost;
    const port = Number.isInteger(overridePort) && overridePort >= 1 && overridePort <= 65535
        ? overridePort
        : advertisedPort;

    return {
        host,
        port,
        advertisedHost,
        advertisedPort,
        overridden: Boolean(overrideHost || port !== advertisedPort)
    };
}

function isTransferConnectionFailure(error) {
    return Boolean(error && [
        'ETIMEDOUT',
        'ECONNREFUSED',
        'EHOSTUNREACH',
        'ENETUNREACH',
        'EADDRNOTAVAIL'
    ].includes(error.code));
}

module.exports = { resolveTransferTarget, isTransferConnectionFailure };
