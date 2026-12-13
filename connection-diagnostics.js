'use strict';

function isConnectionThrottled(reason) {
    return /connection throttled|wait before reconnecting|too many connections/i.test(String(reason || ''));
}

function getReconnectDelay(backoffDelay, reconnectNotBefore, now = Date.now()) {
    return Math.max(backoffDelay, Math.max(0, reconnectNotBefore - now));
}

module.exports = { isConnectionThrottled, getReconnectDelay };
