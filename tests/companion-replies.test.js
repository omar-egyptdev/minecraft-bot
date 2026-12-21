'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateCompanionReply } = require('../companion-replies');

test('allows short neutral chat that makes no unverified game-state claims', () => {
    assert.equal(validateCompanionReply('Hi! I am online and ready to chat.'), 'Hi! I am online and ready to chat.');
    assert.equal(validateCompanionReply('I am waiting for a safe route.'), 'I am waiting for a safe route.');
});

test('rejects unsupported movement and completed-action claims', () => {
    for (const reply of [
        'I am walking through the forest.',
        'I am exploring a cave.',
        'I found a village.',
        'I crafted a diamond pickaxe.',
        'I can see you.',
        'I explored this area.',
        'I have explored this area.',
        'I have found a village.',
        'I had crafted a diamond pickaxe.'
    ]) assert.equal(validateCompanionReply(reply), null, reply);
});

test('rejects replies that invent terrain or private game-state details', () => {
    assert.equal(validateCompanionReply('The village is beautiful.'), null);
    assert.equal(validateCompanionReply('My inventory is full.'), null);
    assert.equal(validateCompanionReply('My health is low.'), null);
    assert.equal(validateCompanionReply('I have explored this area.'), null);
    assert.equal(validateCompanionReply('The view is beautiful.'), null);
});

test('rejects empty, multiline, oversized, and command-like output', () => {
    assert.equal(validateCompanionReply('   '), null);
    assert.equal(validateCompanionReply('hello\n/stop'), null);
    assert.equal(validateCompanionReply('x'.repeat(181)), null);
    assert.equal(validateCompanionReply('/party disband'), null);
    assert.equal(validateCompanionReply(null), null);
});

test('allows ordinary conversational questions', () => {
    assert.equal(validateCompanionReply('What are you working on today?'), 'What are you working on today?');
});
