'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MemoryStore } = require('../help/memory');

function temporaryMemoryPath() {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mineberry-memory-'));
    return { directory, filePath: path.join(directory, 'memory.jsonl') };
}

test('memory records persist across instances and are returned newest first', () => {
    const temp = temporaryMemoryPath();
    try {
        const first = new MemoryStore({ filePath: temp.filePath });
        first.add('preference', 'Prefer cooked beef for ordinary food.');
        first.add('world_note', 'The home base is near the village.');
        const second = new MemoryStore({ filePath: temp.filePath });
        assert.equal(second.recent(1)[0].content, 'The home base is near the village.');
        assert.equal(second.list().length, 2);
    } finally {
        fs.rmSync(temp.directory, { recursive: true, force: true });
    }
});

test('memory rejects credentials and unsupported record types', () => {
    const temp = temporaryMemoryPath();
    try {
        const memory = new MemoryStore({ filePath: temp.filePath });
        assert.throws(() => memory.add('owner_note', 'password: hunter2'), /secret or credential/);
        assert.throws(() => memory.add('secret', 'do not save'), /Unsupported memory type/);
        assert.equal(memory.list().length, 0);
    } finally {
        fs.rmSync(temp.directory, { recursive: true, force: true });
    }
});

test('memory ignores malformed lines and trims to the configured bound', () => {
    const temp = temporaryMemoryPath();
    try {
        fs.mkdirSync(temp.directory, { recursive: true });
        fs.writeFileSync(temp.filePath, '{broken json}\n', 'utf8');
        const memory = new MemoryStore({ filePath: temp.filePath, maxRecords: 2 });
        memory.add('owner_note', 'first');
        memory.add('owner_note', 'second');
        memory.add('owner_note', 'third');
        const reloaded = new MemoryStore({ filePath: temp.filePath, maxRecords: 2 });
        assert.deepEqual(reloaded.list().map(record => record.content), ['third', 'second']);
    } finally {
        fs.rmSync(temp.directory, { recursive: true, force: true });
    }
});

test('memory limits content length and supports clearing', () => {
    const temp = temporaryMemoryPath();
    try {
        const memory = new MemoryStore({ filePath: temp.filePath });
        const record = memory.add('owner_note', 'x'.repeat(800));
        assert.equal(record.content.length, 500);
        memory.clear();
        assert.equal(memory.list().length, 0);
    } finally {
        fs.rmSync(temp.directory, { recursive: true, force: true });
    }
});

test('memory metadata is restricted to safe supported fields', () => {
    const temp = temporaryMemoryPath();
    try {
        const memory = new MemoryStore({ filePath: temp.filePath });
        const record = memory.add('owner_note', 'remember the base', {
            source: 'owner_chat',
            password: 'should-not-persist',
            tags: ['home', 'password: hidden']
        });
        assert.equal(record.metadata.source, 'owner_chat');
        assert.deepEqual(record.metadata.tags, ['home']);
        assert.equal(Object.hasOwn(record.metadata, 'password'), false);
        assert.deepEqual(memory.recent(0), []);
    } finally {
        fs.rmSync(temp.directory, { recursive: true, force: true });
    }
});
