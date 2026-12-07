'use strict';

const { TASK_STATES } = require('./taskQueue');

function planTask(helpMode, intent, context = {}) {
    if (!helpMode || !helpMode.queue || typeof helpMode.authorize !== 'function') {
        return { ok: false, reason: 'Help Mode task services are unavailable.' };
    }
    if (!intent || typeof intent.action !== 'string' || !intent.action.trim()) {
        return { ok: false, reason: 'A task action is required.' };
    }

    const authorization = helpMode.authorize(intent.action, {
        ownerRequested: context.ownerRequested === true,
        isCommonFood: context.isCommonFood === true
    });
    if (!authorization.allowed && !authorization.requiresApproval) {
        return { ok: false, authorization, reason: authorization.reason };
    }

    try {
        const task = helpMode.queue.enqueue({
            type: intent.action,
            description: typeof intent.description === 'string' ? intent.description : '',
            payload: intent.payload && typeof intent.payload === 'object' ? intent.payload : {},
            requiresApproval: authorization.requiresApproval
        });
        return {
            ok: true,
            task,
            authorization,
            requiresApproval: authorization.requiresApproval
        };
    } catch (error) {
        return { ok: false, authorization, reason: error.message };
    }
}

function approveTask(helpMode, id) {
    try {
        return { ok: true, task: helpMode.queue.approve(id) };
    } catch (error) {
        return { ok: false, reason: error.message };
    }
}

function cancelTask(helpMode, id, reason) {
    try {
        if (!helpMode.queue.get(id)) return { ok: false, reason: 'Task not found.' };
        return { ok: true, task: helpMode.queue.cancel(id, reason) };
    } catch (error) {
        return { ok: false, reason: error.message };
    }
}

async function executeNextTask(helpMode, handlers = {}, context = {}) {
    if (!helpMode || !helpMode.queue) return { ok: false, reason: 'Task queue is unavailable.' };
    const task = helpMode.queue.claimNext();
    if (!task) return { ok: false, reason: 'No runnable task is queued.' };

    const handler = handlers[task.type];
    if (typeof handler !== 'function') {
        const failed = helpMode.queue.transition(task.id, TASK_STATES.FAILED, {
            error: 'No executor is registered for this task type.'
        });
        return { ok: false, task: failed, reason: failed.error };
    }

    try {
        const result = await handler(task.payload, context, task);
        helpMode.queue.transition(task.id, TASK_STATES.VERIFYING);
        const verified = typeof context.verify === 'function'
            ? await context.verify(task, result)
            : Boolean(result && result.verified === true);
        if (!verified) {
            const failed = helpMode.queue.transition(task.id, TASK_STATES.FAILED, {
                error: 'Task action returned without a verified postcondition.',
                result
            });
            return { ok: false, task: failed, result, reason: failed.error };
        }
        const completed = helpMode.queue.transition(task.id, TASK_STATES.COMPLETED, { result });
        return { ok: true, task: completed, result };
    } catch (error) {
        const current = helpMode.queue.get(task.id);
        if (current && !['completed', 'failed', 'cancelled'].includes(current.state)) {
            const failed = helpMode.queue.transition(task.id, TASK_STATES.FAILED, { error: error.message });
            return { ok: false, task: failed, reason: error.message };
        }
        return { ok: false, task: current, reason: error.message };
    }
}

module.exports = { planTask, approveTask, cancelTask, executeNextTask };
