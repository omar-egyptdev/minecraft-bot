'use strict';

const TASK_STATES = Object.freeze({
    QUEUED: 'queued',
    AWAITING_APPROVAL: 'awaiting_approval',
    EXECUTING: 'executing',
    VERIFYING: 'verifying',
    COMPLETED: 'completed',
    FAILED: 'failed',
    CANCELLED: 'cancelled',
    PAUSED: 'paused'
});

const TERMINAL_STATES = new Set([
    TASK_STATES.COMPLETED,
    TASK_STATES.FAILED,
    TASK_STATES.CANCELLED
]);

const TRANSITIONS = Object.freeze({
    [TASK_STATES.QUEUED]: new Set([TASK_STATES.EXECUTING, TASK_STATES.AWAITING_APPROVAL, TASK_STATES.CANCELLED, TASK_STATES.PAUSED]),
    [TASK_STATES.AWAITING_APPROVAL]: new Set([TASK_STATES.QUEUED, TASK_STATES.CANCELLED]),
    [TASK_STATES.EXECUTING]: new Set([TASK_STATES.VERIFYING, TASK_STATES.FAILED, TASK_STATES.CANCELLED, TASK_STATES.PAUSED]),
    [TASK_STATES.VERIFYING]: new Set([TASK_STATES.COMPLETED, TASK_STATES.FAILED, TASK_STATES.CANCELLED, TASK_STATES.PAUSED]),
    [TASK_STATES.PAUSED]: new Set([TASK_STATES.QUEUED, TASK_STATES.CANCELLED]),
    [TASK_STATES.COMPLETED]: new Set(),
    [TASK_STATES.FAILED]: new Set(),
    [TASK_STATES.CANCELLED]: new Set()
});

class TaskQueue {
    constructor(options = {}) {
        this.maxTasks = Number.isInteger(options.maxTasks) ? Math.max(1, options.maxTasks) : 100;
        this.tasks = new Map();
        this.nextId = 1;
        this.stopped = false;
        this.activeTaskId = null;
    }

    enqueue(input) {
        if (this.stopped) throw new Error('Help Mode task queue is stopped.');
        if (!input || typeof input !== 'object' || typeof input.type !== 'string' || !input.type.trim()) {
            throw new TypeError('A task requires a non-empty type.');
        }
        if (this.tasks.size >= this.maxTasks) this.pruneTerminal();
        if (this.tasks.size >= this.maxTasks) throw new Error('Task queue is full.');

        const id = this.nextId++;
        const now = Date.now();
        const task = {
            id,
            type: input.type.trim(),
            description: typeof input.description === 'string' ? input.description : '',
            payload: input.payload && typeof input.payload === 'object' ? input.payload : {},
            state: input.requiresApproval ? TASK_STATES.AWAITING_APPROVAL : TASK_STATES.QUEUED,
            createdAt: now,
            updatedAt: now,
            result: null,
            error: null
        };
        this.tasks.set(id, task);
        return this.get(id);
    }

    get(id) {
        const task = this.tasks.get(Number(id));
        return task ? { ...task, payload: { ...task.payload } } : null;
    }

    list({ includeTerminal = true } = {}) {
        return [...this.tasks.values()]
            .filter(task => includeTerminal || !TERMINAL_STATES.has(task.state))
            .map(task => this.get(task.id));
    }

    transition(id, nextState, details = {}) {
        const task = this.tasks.get(Number(id));
        if (!task) throw new Error('Task not found.');
        if (!Object.values(TASK_STATES).includes(nextState)) throw new Error('Unknown task state.');
        if (!TRANSITIONS[task.state].has(nextState)) {
            throw new Error(`Invalid task transition: ${task.state} -> ${nextState}`);
        }
        if ([TASK_STATES.EXECUTING, TASK_STATES.VERIFYING].includes(nextState) &&
            this.activeTaskId !== null && this.activeTaskId !== task.id) {
            throw new Error('Another task is already active.');
        }

        task.state = nextState;
        if ([TASK_STATES.EXECUTING, TASK_STATES.VERIFYING].includes(nextState)) {
            this.activeTaskId = task.id;
        } else if (this.activeTaskId === task.id) {
            this.activeTaskId = null;
        }
        task.updatedAt = Date.now();
        if (Object.prototype.hasOwnProperty.call(details, 'result')) task.result = details.result;
        if (Object.prototype.hasOwnProperty.call(details, 'error')) task.error = String(details.error);
        return this.get(task.id);
    }

    approve(id) {
        const task = this.get(id);
        if (!task || task.state !== TASK_STATES.AWAITING_APPROVAL) {
            throw new Error('Task is not waiting for approval.');
        }
        return this.transition(id, TASK_STATES.QUEUED);
    }

    reject(id, reason = 'Owner rejected the task.') {
        const task = this.get(id);
        if (!task || task.state !== TASK_STATES.AWAITING_APPROVAL) {
            throw new Error('Task is not waiting for approval.');
        }
        return this.transition(id, TASK_STATES.CANCELLED, { error: reason });
    }

    claimNext() {
        if (this.stopped || this.activeTaskId !== null) return null;
        const task = [...this.tasks.values()].find(entry => entry.state === TASK_STATES.QUEUED);
        return task ? this.transition(task.id, TASK_STATES.EXECUTING) : null;
    }

    cancel(id, reason = 'Cancelled by owner.') {
        const task = this.get(id);
        if (!task) throw new Error('Task not found.');
        if (TERMINAL_STATES.has(task.state)) throw new Error('Task is already terminal.');
        return this.transition(id, TASK_STATES.CANCELLED, { error: reason });
    }

    cancelAll(reason = 'Help Mode emergency stop.') {
        for (const task of this.tasks.values()) {
            if (!TERMINAL_STATES.has(task.state)) {
                this.transition(task.id, TASK_STATES.CANCELLED, { error: reason });
            }
        }
    }

    stop(reason) {
        this.stopped = true;
        this.cancelAll(reason);
    }

    resume() {
        this.stopped = false;
    }

    pruneTerminal() {
        for (const [id, task] of this.tasks) {
            if (TERMINAL_STATES.has(task.state)) this.tasks.delete(id);
        }
    }
}

module.exports = { TaskQueue, TASK_STATES, TERMINAL_STATES };
