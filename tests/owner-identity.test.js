'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_OWNER_USERNAME, resolveOwnerUsername, isOwnerUsername } = require('../owner-identity');

test('uses the configured owner when provided', () => {
    assert.equal(resolveOwnerUsername('AnotherOwner'), 'AnotherOwner');
});

test('defaults to the known account when BOT_OWNER is unset or blank', () => {
    assert.equal(resolveOwnerUsername(undefined), DEFAULT_OWNER_USERNAME);
    assert.equal(resolveOwnerUsername('   '), DEFAULT_OWNER_USERNAME);
    assert.equal(DEFAULT_OWNER_USERNAME, 'omarreat7815');
});

test('matches owner usernames case-insensitively and ignores surrounding whitespace', () => {
    assert.equal(isOwnerUsername('OmarReat7815', 'omarreat7815'), true);
    assert.equal(isOwnerUsername(' omarreat7815 ', 'OMARREAT7815'), true);
    assert.equal(isOwnerUsername('someone_else', 'omarreat7815'), false);
});

test('does not treat missing names as the owner', () => {
    assert.equal(isOwnerUsername('', 'omarreat7815'), false);
    assert.equal(isOwnerUsername('omarreat7815', ''), false);
    assert.equal(isOwnerUsername(null, 'omarreat7815'), false);
});
