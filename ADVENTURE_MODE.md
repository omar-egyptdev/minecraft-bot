# Adventure Mode

Adventure Mode is a separate autonomous survival profile. It does not replace Help Mode or Fight Mode.

## Mode commands

- `/mode adventure` — enable Adventure Mode.
- `/mode help` — switch to owner-directed Help Mode.
- `/mode fight` — restore the existing Fight Mode.
- `/adventure status` — show the current deterministic survival/companion goal.
- `/follow` and `/stay` — enable or disable owner-follow behavior.

## Configuration

- `ADVENTURE_AUTO_EAT=true` — automatically eat ordinary food from the hotbar when hunger reaches the configured threshold (default: true).
- `ADVENTURE_FOOD_THRESHOLD=12` — hunger level at or below which Adventure Mode considers eating (range: 4–19).\n- `ADVENTURE_GATHERING_ENABLED=true` — single-block wood/food harvesting is enabled by default. Set it to `false` in `.env` to turn gathering off.

These settings are separate from `HELP_AUTO_EAT` and `HELP_FOOD_THRESHOLD`.

## Resource discovery (stage 1)

Adventure Mode scans a 12-block radius every five seconds while active. It reports:

- Tree candidates: supported log blocks that have nearby matching leaves and at least one safe adjacent standing position. Isolated logs are ignored to reduce the chance of targeting player-built structures.
- Food candidates: mature carrots, potatoes, and beetroot crops with a safe adjacent standing position. Immature crops are ignored. Wheat is deferred until the crafting stage can turn it into edible bread.
- `/adventure status` reports the nearest candidate and counts from the latest scan.

This scanner is read-only. It does not dig, harvest, or replant any block.

## First foundation stage

The first stage establishes a deterministic goal planner and a strict boundary between planning and execution:

1. Emergency stop and connection state take priority.
2. Hunger is handled before companion movement.
3. Owner-follow is considered after urgent survival needs.
4. When no urgent goal is available, the bot observes and waits.

The planner may identify that food or wood gathering is needed and report visible candidates, but it will not pretend that gathering has happened. Until navigation, harvesting, and inventory-verification executors are implemented and tested, the planner marks those goals as blocked.

## Safe resource navigation (stage 2)

When the planner needs food or wood and a candidate is visible, Adventure Mode evaluates safe adjacent work tiles and chooses the shortest known-safe path. Routes are limited to 20 horizontal blocks and 600 visited nodes. The bot checks each waypoint again before moving, does not sprint, and stops if footing becomes unknown or hazardous. If no route exists, it waits and retries after a cooldown. It never walks onto the resource block itself.

Navigation ends beside the target; it does not mine or harvest it unless the separate gathering opt-in is enabled.

## Verified gathering (stage 3)

Gathering is enabled by default with `ADVENTURE_GATHERING_ENABLED=true`. The intended environment is the owner's own Powerupstack-hosted server, not Mineberry. Set the variable to `false` in `.env` to disable gathering.

When enabled, Adventure Mode:
- Rechecks the exact target block, diggability, crop maturity, and interaction reach immediately before breaking it.
- Requires the bot to be standing on one of the target's previously validated safe adjacent tiles.
- Breaks one block per action; it never runs a bulk-mining loop.
- For wood, accepts only the supported log list and rechecks for nearby matching leaves. This is a heuristic, not proof that a log is naturally generated; do not enable it around player builds or protected structures.
- For crops, requires the correct replant item and verified farmland before harvesting. Wheat is deferred because it is not directly edible and bread crafting is not implemented yet.
- Verifies that the expected drop increased in inventory before reporting collection success.
- Attempts crop replanting and reports separately if replant verification fails.
- Uses a cooldown after success or failure and stops movement while the dig/replant action runs.

The executor does not mine stone/ores, open containers, or transfer/drop items. Test in a clear area of your own server first; the `.env` setting can disable gathering at any time.

## Autonomous crafting and equipment progression (stage 4)

Adventure Mode reuses the existing guarded crafting implementation. It plans one crafting operation at a time, using the live recipe registry and the same ingredient inspection that protects rare/protected materials. The progression is deliberately conservative:

- Convert a small amount of gathered logs into matching planks.
- Make a small stick reserve from planks.
- Craft a crafting table when the recipe and materials are available.
- When no table is nearby, place the crafted table only in a two-block-high clear space with verified solid support. Then craft available wooden, stone, or iron pickaxe/axe/shovel upgrades only when they improve the tool currently held in inventory.
- Verify crafted output through inventory counts, then attempt to equip the new tool and verify the equipment slot.

Crafting-table placement is bounded to a nearby clear location with a solid supporting block and is verified by checking the resulting world block. If no safe location is found, placement is refused and the table remains in inventory. It does not consume diamond, emerald, netherite, or other ingredients blocked by the existing crafting safety policy. Only one crafting action runs per cooldown window. Help Mode crafting remains owner-requested and approval-controlled; autonomous crafting is isolated to Adventure Mode.

Stage 4 unit tests and CI do not replace live validation on the Powerupstack server. Confirm recipe behavior and equipped-tool changes in a safe test area before relying on it.

## Safety boundaries

- Adventure Mode never runs Fight Mode's autonomous combat or revenge behavior.
- Adventure Mode has its own ordinary-food setting and threshold; rare healing items are not consumed by this planner.
- Gathering is enabled by default and can be disabled with `ADVENTURE_GATHERING_ENABLED=false`. It only performs the bounded log/crop actions described above; mining, dropping items, opening containers, and crafting remain disabled.
- Unsupported goals are reported, not executed.
- The existing emergency stop remains authoritative.
- Help Mode keeps its existing task queue, permissions, approval rules, memory, and commands.

## Planned progression

1. Survival and companion planner foundation.
2. Safe resource discovery and navigation.
3. Safe wood/food gathering with bounded harvesting, crop replanting, and drop verification.
4. Mining with tool checks, safe approach positions, hazard rejection, and collection verification.
5. Autonomous crafting/equipment progression using verified recipes and resource budgets.
6. Exploration with bounded navigation, return-to-owner behavior, and persistent location notes.
7. Long-horizon goals, storage logistics, base building, and owner-priority scheduling.

A stage is complete only when its action executors, regression tests, documentation, and live validation on the owner's Powerupstack-hosted server are complete. Unit tests alone do not prove live-server compatibility.
