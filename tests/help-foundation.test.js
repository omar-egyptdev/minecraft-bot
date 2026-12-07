'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    ACTIONS,
    TASK_STATES,
    authorizeAction,
    createHelpMode,
    TaskQueue
} = require('../help');

test('read-only observations are allowed without approval', () => {
    assert.equal(authorizeAction(ACTIONS.OBSERVE).allowed, true);
    assert.equal(authorizeAction(ACTIONS.INSPECT_INVENTORY).requiresApproval, false);
});

test('Help Mode categorically denies attacks', () => {
    const result = authorizeAction(ACTIONS.ATTACK, { ownerRequested: true });
    assert.equal(result.allowed, false);
    assert.equal(result.requiresApproval, false);
});

test('common food can be automated, but unknown food cannot', () => {
    assert.equal(authorizeAction(ACTIONS.EAT_COMMON_FOOD, { isCommonFood: true }).allowed, true);
    assert.equal(authorizeAction(ACTIONS.EAT_COMMON_FOOD, { isCommonFood: false }).allowed, false);
});

test('rare items, drops, transfers, and building require explicit approval', () => {
    for (const action of [ACTIONS.USE_RARE_ITEM, ACTIONS.DROP_ITEM, ACTIONS.TRANSFER_ITEMS, ACTIONS.BUILD]) {
        const result = authorizeAction(action, { ownerRequested: true });
        assert.equal(result.allowed, false, action);
        assert.equal(result.requiresApproval, true, action);
    }
});

test('owner request can authorize configured crafting and navigation', () => {
    assert.equal(authorizeAction(ACTIONS.CRAFT_ITEM, { ownerRequested: true }).allowed, true);
    assert.equal(authorizeAction(ACTIONS.NAVIGATE, { ownerRequested: true }).allowed, true);
    assert.equal(authorizeAction(ACTIONS.NAVIGATE, { ownerRequested: false }).allowed, false);
});

test('task queue enforces approval and valid state transitions', () => {
    const queue = new TaskQueue();
    const pending = queue.enqueue({ type: 'build', requiresApproval: true });
    assert.equal(pending.state, TASK_STATES.AWAITING_APPROVAL);
    assert.equal(queue.claimNext(), null);
    queue.approve(pending.id);
    assert.equal(queue.claimNext().state, TASK_STATES.EXECUTING);
    const next = queue.enqueue({ type: 'inspect' });
    assert.equal(queue.claimNext(), null, 'only one task may execute at a time');
    queue.transition(pending.id, TASK_STATES.VERIFYING);
    assert.equal(queue.claimNext(), null, 'verification retains the active task lock');
    queue.transition(pending.id, TASK_STATES.COMPLETED, { result: { blocksPlaced: 4 } });
    assert.equal(queue.get(pending.id).result.blocksPlaced, 4);
    assert.equal(queue.claimNext().id, next.id, 'the next task starts after verification completes');
    assert.throws(() => queue.transition(pending.id, TASK_STATES.EXECUTING), /Invalid task transition/);
});

test('emergency stop cancels active and pending tasks and blocks new work', () => {
    const help = createHelpMode();
    const active = help.queue.enqueue({ type: 'navigate' });
    const pending = help.queue.enqueue({ type: 'build', requiresApproval: true });
    help.queue.claimNext();
    help.emergencyStop();
    assert.equal(help.queue.get(active.id).state, TASK_STATES.CANCELLED);
    assert.equal(help.queue.get(pending.id).state, TASK_STATES.CANCELLED);
    assert.throws(() => help.queue.enqueue({ type: 'inspect' }), /stopped/);
    help.resume();
    assert.equal(help.queue.enqueue({ type: 'inspect' }).state, TASK_STATES.QUEUED);
});

test('task queue rejects invalid tasks and enforces queue bounds', () => {
    const queue = new TaskQueue({ maxTasks: 1 });
    assert.throws(() => queue.enqueue({}), /non-empty type/);
    queue.enqueue({ type: 'inspect' });
    assert.throws(() => queue.enqueue({ type: 'inspect' }), /full/);
});

test('task queue prunes terminal history before rejecting new work at capacity', () => {
    const queue = new TaskQueue({ maxTasks: 1 });
    const first = queue.enqueue({ type: 'inspect' });
    queue.claimNext();
    queue.transition(first.id, TASK_STATES.VERIFYING);
    queue.transition(first.id, TASK_STATES.COMPLETED);
    const second = queue.enqueue({ type: 'inspect' });
    assert.equal(second.state, TASK_STATES.QUEUED);
    assert.equal(queue.get(first.id), null);
});

test('task queue does not report a completed task as cancelled', () => {
    const queue = new TaskQueue();
    const task = queue.enqueue({ type: 'inspect' });
    queue.claimNext();
    queue.transition(task.id, TASK_STATES.VERIFYING);
    queue.transition(task.id, TASK_STATES.COMPLETED);
    assert.throws(() => queue.cancel(task.id), /already terminal/);
});
