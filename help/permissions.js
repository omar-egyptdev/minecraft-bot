'use strict';

const ACTIONS = Object.freeze({
    OBSERVE: 'observe',
    INSPECT_INVENTORY: 'inspect_inventory',
    MONITOR_SURVIVAL: 'monitor_survival',
    EAT_COMMON_FOOD: 'eat_common_food',
    EQUIP_ITEM: 'equip_item',
    ORGANIZE_INVENTORY: 'organize_inventory',
    CRAFT_ITEM: 'craft_item',
    NAVIGATE: 'navigate',
    BUILD: 'build',
    USE_RARE_ITEM: 'use_rare_item',
    DROP_ITEM: 'drop_item',
    TRANSFER_ITEMS: 'transfer_items',
    ATTACK: 'attack'
});

const DEFAULT_POLICY = Object.freeze({
    autoEatCommonFood: true,
    allowOwnerRequestedEquipment: true,
    allowOwnerRequestedOrganization: true,
    allowOwnerRequestedCrafting: true,
    allowOwnerRequestedNavigation: true
});

const ALWAYS_READ_ONLY = new Set([
    ACTIONS.OBSERVE,
    ACTIONS.INSPECT_INVENTORY,
    ACTIONS.MONITOR_SURVIVAL
]);

const ALWAYS_APPROVAL = new Set([
    ACTIONS.BUILD,
    ACTIONS.USE_RARE_ITEM,
    ACTIONS.DROP_ITEM,
    ACTIONS.TRANSFER_ITEMS
]);

function authorizeAction(action, context = {}, policy = {}) {
    const settings = { ...DEFAULT_POLICY, ...policy };

    if (!Object.values(ACTIONS).includes(action)) {
        return { allowed: false, requiresApproval: false, reason: 'Unknown action.' };
    }

    // Help Mode is intentionally non-combat. The combat system belongs to Fight Mode.
    if (action === ACTIONS.ATTACK) {
        return { allowed: false, requiresApproval: false, reason: 'Attacking is disabled in Help Mode.' };
    }

    if (ALWAYS_READ_ONLY.has(action)) {
        return { allowed: true, requiresApproval: false, reason: 'Read-only action.' };
    }

    if (ALWAYS_APPROVAL.has(action)) {
        return { allowed: false, requiresApproval: true, reason: 'This action always requires explicit owner approval.' };
    }

    if (action === ACTIONS.EAT_COMMON_FOOD && settings.autoEatCommonFood && context.isCommonFood === true) {
        return { allowed: true, requiresApproval: false, reason: 'Common food automation is enabled.' };
    }

    const ownerRequestedRules = [
        [ACTIONS.EQUIP_ITEM, settings.allowOwnerRequestedEquipment],
        [ACTIONS.ORGANIZE_INVENTORY, settings.allowOwnerRequestedOrganization],
        [ACTIONS.CRAFT_ITEM, settings.allowOwnerRequestedCrafting],
        [ACTIONS.NAVIGATE, settings.allowOwnerRequestedNavigation]
    ];

    const rule = ownerRequestedRules.find(([candidate]) => candidate === action);
    if (rule && rule[1] && context.ownerRequested === true) {
        return { allowed: true, requiresApproval: false, reason: 'Explicit owner request matches the configured policy.' };
    }

    return {
        allowed: false,
        requiresApproval: true,
        reason: 'Owner approval is required for this action.'
    };
}

module.exports = { ACTIONS, DEFAULT_POLICY, authorizeAction };
