'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHelpMode, ACTIONS, TASK_STATES } = require('../help');
const { planTask, approveTask, cancelTask, executeNextTask } = require('../help/taskPlanner');

test('task planner rejects attacks and queues safe observations', () => {
    const help = createHelpMode();
    const denied = planTask(help, { action: ACTIONS.ATTACK }, { ownerRequested: true });
    assert.equal(denied.ok, false);
    const queued = planTask(help, { action: ACTIONS.OBSERVE, description: 'scan nearby blocks' });
    assert.equal(queued.ok, true);
    assert.equal(queued.task.state, TASK_STATES.QUEUED);
});

test('dangerous actions wait for approval and can be approved or cancelled', () => {
    const help = createHelpMode();
    const planned = planTask(help, { action: ACTIONS.BUILD, description: 'build hut' }, { ownerRequested: true });
    assert.equal(planned.ok, true);
    assert.equal(planned.task.state, TASK_STATES.AWAITING_APPROVAL);
    const approved = approveTask(help, planned.task.id);
    assert.equal(approved.task.state, TASK_STATES.QUEUED);
    const second = planTask(help, { action: ACTIONS.DROP_ITEM }, { ownerRequested: true });
    const cancelled = cancelTask(help, second.task.id, 'Owner changed their mind.');
    assert.equal(cancelled.task.state, TASK_STATES.CANCELLED);
});

test('task executor requires a verified postcondition before completion', async () => {
    const help = createHelpMode();
    const planned = planTask(help, { action: ACTIONS.OBSERVE });
    const result = await executeNextTask(help, {
        observe: async () => ({ verified: true, nearby: 2 })
    });
    assert.equal(result.ok, true);
    assert.equal(result.task.state, TASK_STATES.COMPLETED);
    assert.equal(help.queue.get(planned.task.id).result.nearby, 2);
});

test('task executor fails unverified actions and missing handlers', async () => {
    const help = createHelpMode();
    const planned = planTask(help, { action: ACTIONS.OBSERVE });
    const failed = await executeNextTask(help, { observe: async () => ({ ok: true }) });
    assert.equal(failed.ok, false);
    assert.equal(failed.task.state, TASK_STATES.FAILED);

    const missingHelp = createHelpMode();
    planTask(missingHelp, { action: ACTIONS.OBSERVE });
    const missing = await executeNextTask(missingHelp, {});
    assert.equal(missing.ok, false);
    assert.equal(missing.task.state, TASK_STATES.FAILED);
});

test('emergency stop prevents the planner from claiming queued tasks', async () => {
    const help = createHelpMode();
    planTask(help, { action: ACTIONS.OBSERVE });
    help.emergencyStop();
    const result = await executeNextTask(help, { observe: async () => ({ verified: true }) });
    assert.equal(result.ok, false);
    assert.match(result.reason, /No runnable task/);
});
