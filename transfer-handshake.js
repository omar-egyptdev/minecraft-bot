'use strict';

// Minecraft transfer packets require the next connection to use handshake intent 3,
// not the ordinary login intent 2. Mineflayer's protocol client currently hardcodes 2.
function enableTransferHandshake(client) {
    if (!client || typeof client.write !== 'function') {
        throw new TypeError('A Minecraft protocol client with write() is required');
    }

    const originalWrite = client.write;
    let armed = true;

    function transferWrite(packetName, params, ...rest) {
        if (armed && packetName === 'set_protocol') {
            armed = false;
            return originalWrite.call(this, packetName, {
                ...params,
                nextState: 3
            }, ...rest);
        }
        return originalWrite.call(this, packetName, params, ...rest);
    }

    client.write = transferWrite;
    return function restore() {
        if (client.write === transferWrite) client.write = originalWrite;
    };
}

module.exports = { enableTransferHandshake };
