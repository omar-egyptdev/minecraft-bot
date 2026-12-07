'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MEMORY_VERSION = 1;
const MEMORY_TYPES = new Set(['owner_note', 'preference', 'world_note', 'task_result']);
const SECRET_PATTERNS = [
    /(?:api[_ -]?key|api[_ -]?token|password|passwd|secret|authorization|bearer)\s*[:=]\s*\S+/i,
    /\bsk-[A-Za-z0-9_-]{16,}\b/,
    /\b(?:cf|ghp|github_pat)_[A-Za-z0-9_-]{16,}\b/
];

function cleanContent(value) {
    return String(value || '')
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 500);
}

function containsSecret(value) {
    return SECRET_PATTERNS.some(pattern => pattern.test(value));
}

function sanitizeMetadata(metadata) {
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return {};
    const clean = {};
    if (typeof metadata.source === 'string') {
        const source = cleanContent(metadata.source).slice(0, 40);
        if (source && !containsSecret(source)) clean.source = source;
    }
    if (Array.isArray(metadata.tags)) {
        clean.tags = metadata.tags
            .filter(tag => typeof tag === 'string')
            .map(tag => cleanContent(tag).slice(0, 32))
            .filter(tag => tag && !containsSecret(tag))
            .slice(0, 5);
    }
    if (typeof metadata.taskId === 'string' || Number.isSafeInteger(metadata.taskId)) {
        clean.taskId = String(metadata.taskId).slice(0, 40);
    }
    return clean;
}

class MemoryStore {
    constructor(options = {}) {
        if (typeof options.filePath !== 'string' || !options.filePath.trim()) {
            throw new TypeError('MemoryStore requires a filePath.');
        }
        this.filePath = path.resolve(options.filePath);
        this.maxRecords = Number.isInteger(options.maxRecords) ? Math.max(1, options.maxRecords) : 300;
        this.records = [];
        this.sequence = 0;
        this.load();
    }

    load() {
        this.records = [];
        if (!fs.existsSync(this.filePath)) return this.list();
        let content;
        try {
            content = fs.readFileSync(this.filePath, 'utf8');
        } catch {
            return this.list();
        }

        for (const line of content.split(/\r?\n/)) {
            if (!line.trim()) continue;
            try {
                const record = JSON.parse(line);
                if (!record || record.version !== MEMORY_VERSION ||
                    !MEMORY_TYPES.has(record.type) || typeof record.content !== 'string') continue;
                const clean = cleanContent(record.content);
                if (!clean || containsSecret(clean)) continue;
                this.records.push({
                    version: MEMORY_VERSION,
                    id: String(record.id || ('loaded-' + (++this.sequence))),
                    type: record.type,
                    content: clean,
                    createdAt: Number.isFinite(record.createdAt) ? record.createdAt : Date.now(),
                    metadata: sanitizeMetadata(record.metadata)
                });
            } catch {
                // Ignore malformed/truncated JSONL records and continue loading later lines.
            }
        }
        this.records = this.records.slice(-this.maxRecords);
        return this.list();
    }

    add(type, content, metadata = {}) {
        if (!MEMORY_TYPES.has(type)) throw new Error('Unsupported memory type.');
        const clean = cleanContent(content);
        if (!clean) throw new Error('Memory content is empty.');
        if (containsSecret(clean)) throw new Error('Memory rejected because it appears to contain a secret or credential.');

        const record = {
            version: MEMORY_VERSION,
            id: Date.now() + '-' + (++this.sequence),
            type,
            content: clean,
            createdAt: Date.now(),
            metadata: sanitizeMetadata(metadata)
        };
        this.records.push(record);
        this.records = this.records.slice(-this.maxRecords);
        this.persist();
        return { ...record, metadata: { ...record.metadata } };
    }

    persist() {
        fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
        const body = this.records.map(record => JSON.stringify(record)).join('\n');
        fs.writeFileSync(this.filePath, body ? body + '\n' : '', 'utf8');
    }

    recent(limit = 10) {
        const count = Number.isInteger(limit) ? Math.max(0, Math.min(50, limit)) : 10;
        if (count === 0) return [];
        return this.records.slice(-count).reverse().map(record => ({
            ...record,
            metadata: { ...record.metadata }
        }));
    }

    list() {
        return this.recent(this.maxRecords);
    }

    clear() {
        this.records = [];
        this.persist();
        return true;
    }
}

module.exports = { MemoryStore, MEMORY_TYPES, MEMORY_VERSION, cleanContent, containsSecret };
