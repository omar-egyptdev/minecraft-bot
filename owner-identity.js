'use strict';

const DEFAULT_OWNER_USERNAME = 'omarreat7815';

function resolveOwnerUsername(configuredOwner) {
    const configured = String(configuredOwner ?? '').trim();
    return configured || DEFAULT_OWNER_USERNAME;
}

function isOwnerUsername(candidate, ownerUsername) {
    if (!candidate || !ownerUsername) return false;
    return String(candidate).trim().toLowerCase() === String(ownerUsername).trim().toLowerCase();
}

module.exports = { DEFAULT_OWNER_USERNAME, resolveOwnerUsername, isOwnerUsername };
