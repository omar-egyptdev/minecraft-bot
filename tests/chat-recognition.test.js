'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    stripMinecraftFormatting,
    extractOwnerCommand,
    isOwnerPartyInvite
} = require('../chat-recognition');

const OWNER = 'omarreat7815';

test('extracts plain owner-prefixed commands', () => {
    assert.equal(extractOwnerCommand('omarreat7815: stop', OWNER), 'stop');
    assert.equal(extractOwnerCommand('OMARREAT7815 > follow me', OWNER), 'follow me');
});

test('supports rank tags and MineBerry party chat prefixes', () => {
    assert.equal(extractOwnerCommand('[VIP] omarreat7815: help stop', OWNER), 'help stop');
    assert.equal(extractOwnerCommand('Party > [MVP+] omarreat7815: adventure status', OWNER), 'adventure status');
});

test('strips legacy and extended hexadecimal formatting codes', () => {
    assert.equal(stripMinecraftFormatting('§aomarreat7815§r: §cstop'), 'omarreat7815: stop');
    assert.equal(stripMinecraftFormatting('§x§1§2§3§4§5§6owner'), 'owner');
});

test('does not accept owner names embedded in another player message', () => {
    assert.equal(extractOwnerCommand('someone_else: omarreat7815: stop', OWNER), null);
    assert.equal(extractOwnerCommand('hello, omarreat7815: stop', OWNER), null);
});

test('rejects multiline, oversized, empty, and malformed owner commands', () => {
    assert.equal(extractOwnerCommand('omarreat7815: stop\nother: attack', OWNER), null);
    assert.equal(extractOwnerCommand('omarreat7815: ' + 'x'.repeat(501), OWNER), null);
    assert.equal(extractOwnerCommand('omarreat7815:   ', OWNER), null);
    assert.equal(extractOwnerCommand('owner-name: stop', OWNER), null);
});

test('party invites must be a complete owner-attributed server line', () => {
    assert.equal(isOwnerPartyInvite('omarreat7815 invited you to a party', OWNER), true);
    assert.equal(isOwnerPartyInvite('[VIP] omarreat7815 invited you to a party!', OWNER), true);
    assert.equal(isOwnerPartyInvite('someone_else: omarreat7815 invited you to a party', OWNER), false);
    assert.equal(isOwnerPartyInvite('someone_else says omarreat7815 invited you to a party', OWNER), false);
    assert.equal(isOwnerPartyInvite('omarreat7815 invited you to a party tomorrow', OWNER), false);
});

test('invalid owner configuration never matches', () => {
    assert.equal(extractOwnerCommand('omarreat7815: stop', ''), null);
    assert.equal(isOwnerPartyInvite('omarreat7815 invited you to a party', 'bad name'), false);
});
