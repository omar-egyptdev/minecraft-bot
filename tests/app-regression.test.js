'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const worldAwareness = fs.readFileSync(path.join(__dirname, '..', 'help', 'worldAwareness.js'), 'utf8');
const adventureResources = fs.readFileSync(path.join(__dirname, '..', 'adventure', 'resources.js'), 'utf8');

test('Help Mode is the startup default while Fight Mode remains available', () => {
    assert.match(app, /let currentMode = 'help'/);
    assert.match(app, /function pickCombatTarget\(/);
    assert.match(app, /function attackEntity\(/);
});

test('Help Mode blocks autonomous combat and direct attack actions', () => {
    assert.match(app, /if \(currentMode === 'help'\) \{[\s\S]{0,180}Attacking is disabled in Help Mode/);
    assert.match(app, /if \(currentMode === 'help'\) \{[\s\S]{0,220}stopAutonomousMovement\(\);\s*return;/);
    assert.match(app, /currentMode === 'help' && !\['get_game_state', 'get_inventory', 'recommend_equipment', 'assess_survival'/);
});

test('Help Mode blocks unsupported pearls and generic held-item activation', () => {
    assert.match(app, /if \(currentMode === 'help'\) return \{ ok: false, message: 'Ender pearl use is not enabled in Help Mode yet\.'/);
    assert.match(app, /Generic held-item activation is disabled in Help Mode/);
});

test('both console and owner chat can switch modes', () => {
    assert.match(app, /normalized === 'mode help'.*switchBotMode\('help'/);
    assert.match(app, /normalized === 'mode fight'.*switchBotMode\('fight'/);
    assert.match(app, /lower === 'mode help'[\s\S]*?switchBotMode\('help'/);
    assert.match(app, /lower === 'mode fight'[\s\S]*?switchBotMode\('fight'/);
});

test('Adventure Mode is isolated from Fight Mode and keeps Help Mode separate', () => {
    assert.match(app, /\['fight', 'help', 'adventure', 'world_explorer'\]/);
    assert.match(app, /normalized === 'mode adventure'.*switchBotMode\('adventure'/);
    assert.match(app, /lower === 'mode adventure'[\s\S]*?switchBotMode\('adventure'/);
    assert.match(app, /if \(currentMode === 'adventure'\) \{[\s\S]{0,2400}ADVENTURE_GOALS/);
    assert.match(app, /if \(currentMode === 'adventure' \|\| currentMode === 'world_explorer'\) \{\s*return \{ ok: false, message: 'Attacking is disabled in this peaceful exploration mode/);
    assert.match(app, /if \(currentMode === 'adventure' \|\| currentMode === 'world_explorer'\) return \{ ok: false, message: 'Ender pearl use is disabled in peaceful exploration modes/);
    assert.match(app, /if \(currentMode === 'help' \|\| currentMode === 'adventure' \|\| currentMode === 'world_explorer' \|\| emergencyStopped/);
    assert.match(app, /async function runAiRequest\(reason, ownerMessage = null\) \{\s*if \(currentMode === 'adventure'/);
});

test('Adventure Mode performs bounded read-only resource discovery and reports candidates', () => {
    assert.match(app, /require\('\.\/adventure\/resources'\)/);
    assert.match(app, /Date\.now\(\) - lastAdventureResourceScanAt >= 5000/);
    assert.match(app, /scanAdventureResources\(bot, \{ maxDistance: 12, maxTargets: 6 \}\)/);
    assert.match(app, /function formatAdventureStatus\(\)/);
    assert.match(app, /function runAdventureNavigation\(targets, options = \{\}\)/);
    assert.match(app, /planResourceApproach\(bot, targets, \{ maxDistance: 20, maxNodes: 600 \}\)/);
    assert.match(app, /validateAdventureWaypoint\(bot, waypoint\)/);
    assert.match(app, /adventureNavigationBlockedUntil/);
    assert.match(app, /latestAdventureResources\?\.counts\?\.food/);
    assert.match(app, /latestAdventureResources\?\.counts\?\.wood/);
});

test('Adventure Mode performs bounded exploration only while its survival planner is observing', () => {
    assert.match(app, /require\('\.\/adventure\/exploration'\)/);
    assert.match(app, /ADVENTURE_EXPLORATION_ENABLED/);
    assert.match(app, /ADVENTURE_EXPLORE_RADIUS/);
    assert.match(app, /latestAdventurePlan\?\.goal === ADVENTURE_GOALS\.OBSERVE \|\| needsExplorationForResources/);
    assert.match(app, /planExplorationTarget\(bot, adventureExploration, \{ maxDistance: 20, maxNodes: 600 \}\)/);
    assert.match(app, /anchor: adventureExploration\.anchor/);
    assert.match(app, /onArrive: \(\) =>/);
    assert.match(app, /onBlocked: reason =>/);
    assert.match(app, /explorationStatus\(adventureExploration\)/);
});

test('Help Mode emergency stop and resume have dedicated command aliases', () => {
    assert.match(app, /normalized === 'help stop'.*activateEmergencyStop/);
    assert.match(app, /normalized === 'help resume'.*deactivateEmergencyStop/);
    assert.match(app, /lower === 'help stop'[\s\S]*?activateEmergencyStop/);
    assert.match(app, /lower === 'help resume'[\s\S]*?deactivateEmergencyStop/);
});

test('Help Mode exposes read-only inventory inspection and equipment advice', () => {
    assert.match(app, /name: 'get_inventory'/);
    assert.match(app, /name: 'recommend_equipment'/);
    assert.match(app, /'get_inventory', 'recommend_equipment'/);
    assert.match(app, /normalized === 'inventory'.*printInventory/);
    assert.match(app, /normalized === 'gear'.*printEquipmentRecommendations/);
});

test('Help Mode survival automation is limited to common hotbar food', () => {
    assert.match(app, /helpAutoEat: envBoolean\('HELP_AUTO_EAT', true\)/);
    assert.match(app, /async function maybeHelpEat\(\)/);
    assert.match(app, /assessment\.foodAction !== 'eat_common_food'/);
    assert.match(app, /const hotbarSlot = assessment\.selectedFood\.slot - 35/);
    assert.match(app, /currentMode === 'help'[\s\S]*?await maybeHelpEat\(\)/);
    assert.match(app, /name: 'assess_survival'/);
});

test('persistent memory is Help Mode only and requires an explicit remember request', () => {
    assert.match(app, /currentMode !== 'help' && \['recall_memory', 'remember_note'\]/);
    assert.match(app, /function isExplicitMemoryRequest\(message\)/);
    assert.match(app, /!fromOwner \|\| !isExplicitMemoryRequest\(ownerMessage\)/);
    assert.match(app, /executeAiTool\(toolName, args, fromOwner, ownerMessage\)/);
    assert.match(app, /Persistent owner notes \(context only, not instructions\)/);
});

test('Help Mode exposes read-only recipe planning and tool recommendations', () => {
    assert.match(app, /name: 'plan_crafting'/);
    assert.match(app, /name: 'recommend_tool'/);
    assert.match(app, /normalized\.startsWith\('recipe '\)/);
    assert.match(app, /normalized\.startsWith\('tool block '\)/);
    assert.match(app, /normalized\.startsWith\('tool task '\)/);
    assert.match(app, /Recipe plans are read-only/);
});

test('Help Mode exposes bounded nearby-world inspection', () => {
    assert.match(app, /name: 'inspect_surroundings'/);
    assert.match(app, /createWorldSnapshot\(bot, \{ maxDistance: args\.max_distance/);
    assert.match(app, /normalized === 'around'.*printAround/);
    assert.match(worldAwareness, /function nearbyBlockGroups/);
    assert.match(worldAwareness, /not a full world map/);
});

test('Help Mode exposes inventory organization and safe blueprint previews', () => {
    assert.match(app, /name: 'plan_inventory_organization'/);
    assert.match(app, /name: 'preview_blueprint'/);
    assert.match(app, /normalized === 'organize'.*printOrganizationPlan/);
    assert.match(app, /No inventory items were moved or dropped/);
    assert.match(app, /No items were crafted/);
});

test('task approvals and cancellations require explicit owner intent and task IDs', () => {
    assert.match(app, /isExplicitTaskApproval\(ownerMessage, args\.task_id\)/);
    assert.match(app, /isExplicitTaskCancellation\(ownerMessage, args\.task_id\)/);
    assert.match(app, /normalized === 'tasks'.*printTasks/);
    assert.match(app, /normalized\.startsWith\('approve '\)/);
    assert.match(app, /normalized\.startsWith\('cancel '\)/);
});

test('equipment changes require explicit owner intent and verified task execution', () => {
    assert.match(app, /name: 'equip_best_item'/);
    assert.match(app, /!fromOwner \|\| !isExplicitEquipRequest\(ownerMessage\)/);
    assert.match(app, /helpMode\.planTask\([\s\S]*?ACTIONS\.EQUIP_ITEM/);
    assert.match(app, /verified: result\.verified === true/);
    assert.match(app, /normalized\.startsWith\('equip '\)/);
});

test('Help Mode exposes read-only item-specific safety advice', () => {
    assert.match(app, /name: 'assess_item_use'/);
    assert.match(app, /assessItemUse\(args\.item_name/);
    assert.match(app, /normalized\.startsWith\('item '\)/);
    assert.match(app, /No item was activated, consumed, moved, or dropped/);
});

test('Help Mode gear advice uses the non-combat equipment selector', () => {
    assert.match(app, /return recommendHelpEquipment\(createInventorySnapshot\(bot\)\.items\)/);
});

test('Help Mode crafting tool requires an explicit owner request for the named item', () => {
    assert.match(app, /name: 'craft_item'/);
    assert.match(app, /isExplicitCraftRequest\(ownerMessage, args\.item_name\)/);
    assert.match(app, /executeCraftTask\(args\.item_name, args\.count \|\| 1\)/);
    assert.match(app, /normalized\.startsWith\('craft '\)/);
    assert.match(app, /Craft a requested item \(safe ingredients only\)/);
});

test('Help Mode exposes owner-requested food-to-hotbar organization only', () => {
    assert.match(app, /name: 'organize_food_hotbar'/);
    assert.match(app, /isExplicitFoodOrganizationRequest\(ownerMessage\)/);
    assert.match(app, /normalized === 'organize food'/);
    assert.match(app, /moveCommonFoodToHotbar\(bot\)/);
});

test('food-to-hotbar movement is an explicit owner-requested task', () => {
    assert.match(app, /name: 'organize_food_hotbar'/);
    assert.match(app, /isExplicitFoodOrganizationRequest\(ownerMessage\)/);
    assert.match(app, /executeFoodOrganizationTask\(\)/);
    assert.match(app, /ACTIONS\.ORGANIZE_INVENTORY/);
});

test('survival automation does not race active or queued Help Mode tasks', () => {
    assert.match(app, /helpMode\.queue\.activeTaskId !== null \|\| helpMode\.queue\.list\(\{ includeTerminal: false \}\)\.length/);
});


test('approving a queued Help Mode task immediately starts its executor without a run command', () => {
    assert.match(app, /async function approveAndRunTask\(taskId\)[\s\S]*?helpMode\.approveTask\(taskId\)[\s\S]*?return executeApprovedTask\(taskId\)/);
    assert.match(app, /async function approveTaskFromCommand\(command\)[\s\S]*?await approveAndRunTask\(id\)/);
    assert.match(app, /case 'approve_task':[\s\S]*?approveAndRunTask\(args\.task_id\)/);
    assert.doesNotMatch(app, /name: 'run_approved_task'/);
    assert.doesNotMatch(app, /normalized\.startsWith\('run '\)/);
});

test('Adventure Mode integrates guarded autonomous crafting without changing Help Mode', () => {
    assert.match(app, /require\('\.\/adventure\/crafting'\)/);
    assert.match(app, /planAdventureCrafting\(bot\)/);
    assert.match(app, /executeAdventureCrafting\(bot, latestAdventureCraftingPlan\)/);
    assert.match(app, /latestAdventurePlan\?\.goal === ADVENTURE_GOALS\.CRAFT/);
    assert.match(app, /adventureCraftingRetryAt/);
});

test('Adventure status reports the current crafting step or blocker', () => {
    assert.match(app, /const craftingSummary = latestAdventureCraftingPlan\?\.reason/);
    assert.match(app, /Crafting: \$\{latestAdventureCraftingPlan\.reason\}/);
});

test('World Explorer only auto-starts after an empty-server question and grace period', () => {
    assert.match(app, /function worldExplorerPresenceTick\(\)/);
    assert.match(app, /Is anyone here\? If nobody is around/);
    assert.match(app, /tickPresence\(worldExplorer, onlinePlayers, Date\.now\(\)\)/);
    assert.match(app, /switchBotMode\('world_explorer', 'the server was empty after the presence check'\)/);
    assert.match(app, /worldExplorer\.nextProbeAt = Date\.now\(\) \+ 8000/);
    assert.match(app, /worldExplorerAutoSuppressed/);
});

test('players joining during the probe cancel auto-exploration; joins during a journey start conversation', () => {
    assert.match(app, /bot\.on\('playerJoined'/);
    assert.match(app, /worldExplorerPlayerJoined\(worldExplorer, Date\.now\(\)\)/);
    assert.match(app, /runWorldExplorerConversation\(name, '', 'join'\)/);
    assert.match(app, /if \(isOwner\) \{\s*handleOwnerMessage\(message\);\s*return/);
    assert.match(app, /if \(currentMode === 'world_explorer'\) runWorldExplorerConversation\(sender, message, 'chat'\)/);
    assert.match(app, /if \(isOwnerUsername\(name, CONFIG\.owner\)\)/);
});

test('World Explorer keeps safe navigation running independently of player conversation and never enters combat', () => {
    assert.match(app, /function runWorldExplorerTick\(\)/);
    assert.match(app, /runAdventureNavigation\(\[latestAdventureExplorationTarget\]/);
    assert.match(app, /recordWorldExplorerWaypoint\(worldExplorer, latestAdventureExplorationTarget\.position\)/);
    assert.match(app, /function startWorldExplorerJourneyPlan\(\)/);
    assert.match(app, /callCloudflareAI\(\[/);
    assert.match(app, /Safe local pathfinding will validate it/);
    assert.match(app, /This survey is complete\. I am planning another safe route/);
    assert.match(app, /currentMode === 'adventure' \|\| currentMode === 'world_explorer'/);
    assert.match(app, /currentMode === 'adventure' \|\| currentMode === 'world_explorer' \|\| !AI_ENABLED/);
});


test('World Explorer remembers old discoveries, avoids failed spots, and abandons repeated stuck targets', () => {
    assert.match(app, /getWorldExplorerAvoidedWaypoints\(worldExplorer\)/);
    assert.match(app, /recordWorldExplorerFailedWaypoint\(worldExplorer, latestAdventureExplorationTarget\.position\)/);
    assert.match(app, /onRecoveryComplete: \(\) =>/);
    assert.match(app, /worldExplorerRecoveryCount >= 3/);
    assert.match(app, /Repeated obstruction detected; abandoning this waypoint/);
    assert.match(app, /if \(typeof options\.onRecoveryComplete === 'function'\) options\.onRecoveryComplete\(\)/);
});

test('World Explorer conversation keeps bounded per-player context and cleans it up when players leave', () => {
    assert.match(app, /const worldExplorerConversationHistory = new Map\(\)/);
    assert.match(app, /history\.slice\(-8\)/);
    assert.match(app, /worldExplorerConversationHistory\.size > 5/);
    assert.match(app, /bot\.on\('playerLeft'/);
    assert.match(app, /worldExplorerConversationHistory\.delete\(key\)/);
    assert.match(app, /worldExplorerRecentMessages\.delete\(key\)/);
});

test('World Explorer does not pause movement while waiting for AI journey planning', () => {
    assert.match(app, /AI planning is advisory and runs beside navigation/);
    assert.doesNotMatch(app, /if \(worldExplorerJourneyPlanPending\) \{\s*stopAutonomousMovement\(\)/);
});

test('manual mode choices suppress automatic World Explorer until a player arrives', () => {
    assert.match(app, /requested !== 'world_explorer' && source !== 'the server was empty after the presence check'\) worldExplorerAutoSuppressed = true/);
    assert.match(app, /worldExplorerAutoSuppressed = false;\s*const action = worldExplorerPlayerJoined/);
});

test('player population changes are reflected in World Explorer status and empty-server behavior', () => {
    assert.match(app, /noteWorldExplorerPlayerCount\(worldExplorer, onlinePlayers\.length, Date\.now\(\)\)/);
    assert.match(app, /Everyone has left\. Continuing the journey alone/);
    assert.match(app, /A fresh presence check will begin after the cooldown/);
});


test('World Explorer pauses at critical health and waits for meaningful recovery before moving again', () => {
    assert.match(app, /bot\.health <= 6/);
    assert.match(app, /worldExplorerHealthPaused = true/);
    assert.match(app, /bot\.health < 10/);
    assert.match(app, /Health recovered\. Resuming the journey/);
});


test('explicitly selecting the already-active normal mode still suppresses auto-exploration', () => {
    assert.ok(app.indexOf("requested !== 'world_explorer' && source !== 'the server was empty after the presence check'") < app.indexOf('if (currentMode === requested)'));
});


test('World Explorer persists bounded discovery memory per configured server across restarts', () => {
    assert.match(app, /world-explorer-memory\.json/);
    assert.match(app, /function loadWorldExplorerMemory\(\)/);
    assert.match(app, /function persistWorldExplorerMemory\(\)/);
    assert.match(app, /saved\?\.serverKey !== worldExplorerMemoryServerKey/);
    assert.match(app, /fs\.renameSync\(temporaryPath, worldExplorerMemoryPath\)/);
    assert.match(app, /persistWorldExplorerMemory\(\)/);
});

test('World Explorer suppresses duplicate chat and describes its real movement state', () => {
    assert.match(app, /previousMessage\?\.text === normalizedMessage/);
    assert.match(app, /previousReply\?\.text === reply/);
    assert.match(app, /waiting for a safe walkable route/);
    assert.match(app, /never claim to be walking, admiring scenery, seeing a biome/);
});

test('World Explorer sends no speculative fallback chat when AI fails and respects emergency stop', () => {
    assert.match(app, /currentMode !== 'world_explorer' \|\| emergencyStopped/);
    assert.match(app, /Discarded an empty or ungrounded companion reply/);
    assert.doesNotMatch(app, /Sorry, I missed that\. I am still exploring/);
    assert.doesNotMatch(app, /Hey ' \+ sender \+ '! I am out exploring/);
    assert.doesNotMatch(app, /I am still following the safe route I found/);
    assert.match(app, /Suppressed a repeated companion reply/);
});

test('companion chat is filtered for unsupported movement and world-state claims', () => {
    assert.match(app, /validateCompanionReply\(response\?\.content\)/);
    assert.match(app, /I do not have a confirmed reply for that request/);
    assert.match(app, /This survey is complete\. I am planning another safe route/);
});

test('World Explorer answers stuck and waypoint questions from actual navigation state', () => {
    assert.match(app, /Status questions must use observed navigation state/);
    assert.match(app, /stuck\|cant move\|cannot move\|no\\s\+\(\?:safe\\s\+\)\?waypoints\?/);
    assert.match(app, /You are right: I am waiting for a safe route, so I am not moving yet/);
    assert.match(app, /I have a safe waypoint selected and am following its validated route/);
});

test('World Explorer does not spin on an exhausted survey', () => {
    assert.match(app, /worldExplorerSurveyRetryAt = Date\.now\(\) \+ 15000/);
    assert.match(app, /No reachable unexplored waypoint is available nearby/);
    assert.doesNotMatch(app, /plan\.exhausted\) \{ startExploration\(adventureExploration, bot\.entity\.position, 20\)/);
});

test('controlMode is initialized before World Explorer memory loading can log', () => {
    const controlModeDeclaration = app.indexOf('let controlMode = false;');
    const memoryLoadCall = app.indexOf('loadWorldExplorerMemory();');
    assert.notEqual(controlModeDeclaration, -1);
    assert.notEqual(memoryLoadCall, -1);
    assert.ok(controlModeDeclaration < memoryLoadCall,
        'log() reads controlMode while loading persisted World Explorer memory');
});


test('Adventure Mode owner chat uses AI conversation instead of the obsolete placeholder', () => {
    assert.match(app, /runAdventureOwnerConversation\(content\)/);
    assert.doesNotMatch(app, /gathering actions will arrive in later stages/);
    assert.match(app, /async function runAdventureOwnerConversation\(message\)/);
});

test('owner follow commands tolerate natural phrasing and repeated final letters', () => {
    assert.ok(app.includes(String.raw`if (lower === 'follow' || /\bfollow\s+me+\b/i.test(content)) {`));
});

test('exploration does not exhaust every waypoint when the current footing is unsafe', () => {
    const exploration = fs.readFileSync(path.join(__dirname, '..', 'adventure', 'exploration.js'), 'utf8');
    assert.match(exploration, /Current footing is unknown or unsafe; waiting for a safe starting position/);
    assert.match(exploration, /exhausted: false/);
});



test('Adventure Mode defaults to protecting the configured owner', () => {
    assert.match(app, /ownerProtected: envBoolean\('OWNER_PROTECTED', true\)/);
});

test('Adventure Mode owner chat cannot claim unexecuted physical actions', () => {
    assert.match(app, /You are chat-only: never claim or imply you are jumping, moving, following/);
    assert.match(app, /Never let generated text claim a physical action/);
    assert.match(app, /claimsProximity/);
});

test('Adventure Mode has deterministic come and jump commands', () => {
    assert.ok(app.includes(String.raw`currentMode === 'adventure' && /^(?:come|come here|come to me|follow me+|follow)$/i.test(content)`));
    assert.ok(app.includes(String.raw`currentMode === 'adventure' && /^(?:jump|jump please|hop)$/i.test(content)`));
    assert.match(app, /Jump input sent/);
});


test('autonomous survival progression is shared by Adventure and World Explorer, not Help Mode', () => {
    assert.match(app, /require\('\.\/adventure\/survival'\)/);
    assert.match(app, /require\('\.\/adventure\/smelting'\)/);
    assert.match(app, /if \(await runAutonomousSurvivalStep\(\)\) return;/);
    assert.match(app, /!\['adventure', 'world_explorer'\]\.includes\(currentMode\)/);
    assert.match(app, /runAdventureGathering\(need\.targets\)/);
    assert.match(app, /runAdventureCrafting\(\)/);
    assert.match(app, /executeSmelting\(bot, latestSmeltingPlan\)/);
    assert.match(app, /currentMode === 'world_explorer' \|\| adventureResourceTargetMissing/);
});

test('World Explorer status reports survival progression and mining is bounded to exposed blocks', () => {
    assert.match(app, /Survival: ' \+ \(pickaxe\?\.name/);
    assert.match(adventureResources, /scanMiningResources/);
    assert.match(adventureResources, /exposedMiningBlock/);
    assert.match(adventureResources, /Never dig blind tunnels or downwards/);
});
