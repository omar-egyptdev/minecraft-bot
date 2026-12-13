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
- `ADVENTURE_FOOD_THRESHOLD=12` — hunger level at or below which Adventure Mode considers eating (range: 4–19).

These settings are separate from `HELP_AUTO_EAT` and `HELP_FOOD_THRESHOLD`.

## First foundation stage

The first stage establishes a deterministic goal planner and a strict boundary between planning and execution:

1. Emergency stop and connection state take priority.
2. Hunger is handled before companion movement.
3. Owner-follow is considered after urgent survival needs.
4. When no urgent goal is available, the bot observes and waits.

The planner may identify that food gathering is needed, but it will not pretend that gathering has happened. Until the mining, harvesting, navigation, and inventory-verification executors are implemented and tested, the planner marks that goal as blocked.

## Safety boundaries

- Adventure Mode never runs Fight Mode's autonomous combat or revenge behavior.
- Adventure Mode has its own ordinary-food setting and threshold; rare healing items are not consumed by this planner.
- The planner does not mine, dig, place blocks, drop items, open containers, or craft during this foundation stage.
- Unsupported goals are reported, not executed.
- The existing emergency stop remains authoritative.
- Help Mode keeps its existing task queue, permissions, approval rules, memory, and commands.

## Planned progression

1. Survival and companion planner foundation.
2. Safe wood/food gathering with bounded harvesting and drop verification.
3. Mining with tool checks, safe approach positions, hazard rejection, and collection verification.
4. Autonomous crafting/equipment progression using verified recipes and resource budgets.
5. Exploration with bounded navigation, return-to-owner behavior, and persistent location notes.
6. Long-horizon goals, storage logistics, base building, and owner-priority scheduling.

A stage is complete only when its action executors, regression tests, documentation, and live MineBerry validation are complete. Unit tests alone do not prove live-server compatibility.
