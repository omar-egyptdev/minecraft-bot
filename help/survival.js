'use strict';

const FOOD_PRIORITY = Object.freeze({
    cooked_beef: 100,
    steak: 100,
    cooked_porkchop: 95,
    cooked_mutton: 90,
    cooked_chicken: 80,
    cooked_rabbit: 75,
    cooked_fish: 70,
    cooked_cod: 70,
    cooked_salmon: 70,
    baked_potato: 65,
    bread: 60,
    pumpkin_pie: 55,
    carrot: 35,
    apple: 30,
    melon: 20,
    cookie: 15
});

function assessSurvival(state = {}, inventory = {}, policy = {}) {
    const health = Number(state.health);
    const food = Number(state.food);
    if (!Number.isFinite(health) || !Number.isFinite(food)) {
        return { available: false, reason: 'Health or hunger telemetry is unavailable.' };
    }

    const foodThreshold = Number.isFinite(policy.foodThreshold)
        ? Math.max(1, Math.min(19, policy.foodThreshold))
        : 12;
    const lowHealthThreshold = Number.isFinite(policy.lowHealthThreshold)
        ? Math.max(1, Math.min(19, policy.lowHealthThreshold))
        : 8;
    const autoEatCommonFood = policy.autoEatCommonFood !== false;

    const items = Array.isArray(inventory.items) ? inventory.items : [];
    const commonFoods = items
        .filter(item => item && item.isCommonFood === true && item.count > 0)
        .sort((a, b) => (FOOD_PRIORITY[b.name] || 0) - (FOOD_PRIORITY[a.name] || 0));
    const hotbarFood = commonFoods.find(item => item.slot >= 36 && item.slot <= 44) || null;
    const anyCommonFood = commonFoods[0] || null;

    let foodAction = 'none';
    let requiresApproval = false;
    if (food <= foodThreshold) {
        if (hotbarFood && autoEatCommonFood) {
            foodAction = 'eat_common_food';
        } else if (anyCommonFood) {
            foodAction = hotbarFood ? 'request_food_approval' : 'move_food_to_hotbar';
            requiresApproval = true;
        } else {
            foodAction = 'find_food';
        }
    }

    const rareHealingItem = items.find(item =>
        item && item.count > 0 && ['golden_apple', 'enchanted_golden_apple'].includes(item.name)
    ) || null;

    return {
        available: true,
        health,
        food,
        healthStatus: health <= lowHealthThreshold ? 'low' : 'stable',
        hungerStatus: food <= foodThreshold ? 'hungry' : 'satisfied',
        foodThreshold,
        foodAction,
        selectedFood: foodAction === 'eat_common_food'
            ? hotbarFood
            : (foodAction === 'request_food_approval' || foodAction === 'move_food_to_hotbar' ? anyCommonFood : null),
        requiresApproval,
        rareHealingRecommendation: health <= lowHealthThreshold && rareHealingItem
            ? { name: rareHealingItem.name, slot: rareHealingItem.slot, requiresApproval: true }
            : null
    };
}

module.exports = { assessSurvival };
