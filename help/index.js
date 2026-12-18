'use strict';

const { ACTIONS, DEFAULT_POLICY, authorizeAction } = require('./permissions');
const { TaskQueue, TASK_STATES, TERMINAL_STATES } = require('./taskQueue');
const { classifyItem, createInventorySnapshot, recommendEquipment } = require('./inventory');
const { assessSurvival } = require('./survival');
const { MemoryStore, MEMORY_TYPES } = require('./memory');
const { planCrafting, inspectCraftingApproval, executeCrafting, isExplicitCraftRequest } = require('./crafting');
const { recommendToolForBlock, recommendToolForTask } = require('./toolAdvisor');
const { createWorldSnapshot, nearbyEntities, nearbyBlockGroups } = require('./worldAwareness');
const { planInventoryOrganization, moveCommonFoodToHotbar, isExplicitFoodOrganizationRequest, planInventorySorting, sortInventorySafely } = require('./organization');
const { validateBlueprint, previewBlueprint } = require('./blueprint');
const { planTask, approveTask, cancelTask, executeNextTask } = require('./taskPlanner');
const { assessItemUse } = require('./itemAdvisor');
const { inspectPotionEffects, inspectPotionForUse, useApprovedPotion } = require('./potions');
const { findNearbyContainer, validateTransferRequest, executeChestTransfer } = require('./storage');
const { validateDisposalRequest, disposeInventoryItem } = require('./disposal');
const { findSafePath, isWalkable, getLookaheadWaypoint, advanceNavigationPathIndex, scanNearbyTerrain, getElevationAction, createNavigationProgressTracker, observeNavigationProgress, rememberUnsafeWaypoint } = require('./navigation');
const { validateBuildEnvironment, placeBlueprintBatch, MAX_BUILD_PLACEMENTS } = require('./build');
const { equipBestItem, DESTINATION_BY_ROLE, isExplicitEquipRequest, recommendHelpEquipment } = require('./equipment');

function createHelpMode(options = {}) {
    const queue = new TaskQueue({ maxTasks: options.maxTasks });
    const policy = { ...DEFAULT_POLICY, ...(options.policy || {}) };

    return {
        queue,
        policy,
        authorize(action, context) {
            return authorizeAction(action, context, policy);
        },
        planTask(intent, context) {
            return planTask(this, intent, context);
        },
        approveTask(id) {
            return approveTask(this, id);
        },
        cancelTask(id, reason) {
            return cancelTask(this, id, reason);
        },
        executeNextTask(handlers, context) {
            return executeNextTask(this, handlers, context);
        },
        emergencyStop(reason = 'Help Mode emergency stop.') {
            queue.stop(reason);
        },
        resume() {
            queue.resume();
        }
    };
}

module.exports = {
    ACTIONS,
    DEFAULT_POLICY,
    authorizeAction,
    TaskQueue,
    TASK_STATES,
    TERMINAL_STATES,
    classifyItem,
    createInventorySnapshot,
    recommendEquipment,
    assessSurvival,
    assessItemUse,
    inspectPotionEffects,
    inspectPotionForUse,
    useApprovedPotion,
    findNearbyContainer,
    validateTransferRequest,
    executeChestTransfer,
    validateDisposalRequest,
    disposeInventoryItem,
    findSafePath,
    isWalkable,
    getLookaheadWaypoint,
    advanceNavigationPathIndex,
    scanNearbyTerrain,
    getElevationAction,
    createNavigationProgressTracker,
    observeNavigationProgress,
    rememberUnsafeWaypoint,
    validateBuildEnvironment,
    placeBlueprintBatch,
    MAX_BUILD_PLACEMENTS,
    MemoryStore,
    MEMORY_TYPES,
    planCrafting,
    inspectCraftingApproval,
    executeCrafting,
    isExplicitCraftRequest,
    recommendToolForBlock,
    recommendToolForTask,
    createWorldSnapshot,
    nearbyEntities,
    nearbyBlockGroups,
    planInventoryOrganization,
    moveCommonFoodToHotbar,
    isExplicitFoodOrganizationRequest,
    planInventorySorting,
    sortInventorySafely,
    validateBlueprint,
    previewBlueprint,
    planTask,
    approveTask,
    cancelTask,
    executeNextTask,
    equipBestItem,
    DESTINATION_BY_ROLE,
    isExplicitEquipRequest,
    recommendHelpEquipment,
    createHelpMode
};
