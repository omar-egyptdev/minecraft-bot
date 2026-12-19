# Adventure Mode

Adventure Mode is an autonomous survival and companion profile. It does not replace Help Mode or Fight Mode.

## Mode commands

- /mode adventure — enable Adventure Mode.
- /mode help — switch to owner-directed Help Mode.
- /mode fight — restore the existing Fight Mode.
- /adventure status — show the current deterministic survival/companion goal and resource/crafting/smelting status.
- /follow and /stay — enable or disable owner-follow behavior.

## Configuration

- ADVENTURE_AUTO_EAT=true — automatically eat ordinary food from the hotbar when hunger reaches the configured threshold.
- ADVENTURE_FOOD_THRESHOLD=12 — hunger level at or below which Adventure Mode considers eating (range: 4–19).
- ADVENTURE_GATHERING_ENABLED=true — enables bounded autonomous gathering, mining, and smelting progression in Adventure Mode and World Explorer. Set it to false to disable these destructive resource actions while leaving waypoint exploration enabled.

These settings are separate from HELP_AUTO_EAT and HELP_FOOD_THRESHOLD. Help Mode's owner-directed tasks and approval rules are unchanged.

## Resource discovery and navigation

Adventure Mode scans a bounded local radius every five seconds. It recognizes:
- Tree logs with nearby matching leaves and a safe adjacent standing position.
- Mature carrots, potatoes, and beetroot crops with safe adjacent standing positions.
- Exposed stone, coal, iron, copper, gold, redstone, lapis, diamond, and emerald ore blocks with safe adjacent standing positions.

Mining candidates must be exposed to air or cave-air, not adjacent to water or lava, and with no mob within eight blocks; the bot does not dig blind tunnels or downwards to reach a resource. The existing safe pathfinder validates each route and each waypoint. Resource scans are discovery only; the separate executor rechecks the exact block and inventory immediately before mining.

## Autonomous survival and progression

The same deterministic progression engine is used in Adventure Mode and World Explorer:

1. Gather starter logs, craft matching planks and sticks, then craft and place a crafting table.
2. Craft and equip a wooden pickaxe and other useful starter tools.
3. Mine exposed stone and coal using the appropriate pickaxe, then craft stone tools and collect cobblestone.
4. Craft and place a furnace when enough cobblestone is available.
5. Mine exposed iron ore with a stone-or-better pickaxe. Gather coal or use spare planks as fuel, smelt raw iron, collect the output, and craft/equip iron tools.
6. With an iron-or-better pickaxe, mine exposed diamond ore when available and craft/equip diamond tools when enough diamonds have been collected.
7. Smelt supported raw gold, copper, and ordinary raw foods when a furnace, input, and fuel are available. Resume exploration when there is no safe resource task.

The planner crafts one bounded recipe at a time. It reuses the existing recipe and ingredient inspection, verifies inventory increases, and equips tool upgrades only after crafting is verified. Furnace placement requires clear space and solid support. Smelting is serviced in short passes: the bot loads a small batch, closes the furnace, and later returns to collect completed output.

Food safety and urgent companion behavior take priority. Adventure Mode can follow the owner; survival actions are considered when it is not actively following or servicing a higher-priority food goal.

## Mining and safety limits

- One block is mined per action; there is no bulk-mining loop.
- Stone and coal require a wooden-or-better pickaxe; iron, copper, gold, redstone, and lapis require a stone-or-better pickaxe; diamond and emerald require an iron-or-better pickaxe.
- The expected drop must appear in inventory before a gathering action is reported as verified.
- Trees are selected by supported log names and nearby matching leaves. This is a heuristic, not proof that a log is naturally generated; do not enable gathering around protected player builds.
- Crops are harvested only when mature and only when the correct replant item and farmland are verified.
- The bot does not dig shafts, tunnel blindly, or dig downward. It may mine an already exposed cave-wall ore only when the safe pathfinder can reach a valid standing position and no mob is within eight blocks; it does not excavate cave passages or attempt Nether/End progression.
- Storage logistics, base building, enchanting, smithing/netherite, and deep mining are not included yet.
- ADVENTURE_GATHERING_ENABLED=false disables gathering/mining/smelting actions. Emergency stop remains authoritative.

This progression is broader than a roaming demo, but automated tests cannot prove compatibility with every server/protocol/plugin combination. Live MineBerry/hosted-server validation is still required before treating it as production-safe.
