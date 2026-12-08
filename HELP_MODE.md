# Help Mode

Help Mode is a separate behavior profile inside the existing bot. Fight Mode remains the startup default.

## Commands

| Command | Description |
|---|---|
| `/mode help` | Switch into Help Mode |
| `/mode fight` | Return to the existing Fight Mode |
| `/inventory` | Print inventory, item categories, and protected valuables |
| `/gear` | Recommend the best available armor and non-combat tools |
| `/equip <role>` | Equip the best available armor or non-combat tool after an explicit request |
| `/survival` | Print health, hunger, food, and rare-healing assessment |
| `/item <name>` | Check whether an exact inventory item is safe to use |
| `/drink <slot>` | Queue a recognized beneficial drinkable potion; it executes automatically after approval |
| `/recipe <item> [count]` | Check recipe availability and current ingredients; does not craft |
| `/craft <item> [count]` | Craft a requested item using safe, identified ingredients |
| `/tool block <name>` | Recommend a tool for a block |
| `/tool task <text>` | Recommend a tool for a task |
| `/around` | Inspect nearby entities, workstations, storage, ores, and hazards |
| `/organize` | Suggest safe inventory organization without moving items |
| `/sort` | Sort and consolidate compatible ordinary main-inventory stacks while leaving protected items, armor, and hotbar untouched |
| `/transfer <deposit|withdraw> <item> <count>` | Queue an exact chest/barrel transfer; it executes automatically after approval |
| `/discard <item> <count>` | Queue exact-count item disposal; it executes automatically after approval |
| `/organize food` | Move one ordinary food stack to an empty hotbar slot after an explicit request |
| `/tasks` | List active Help Mode tasks |
| `/approve <task-id>` | Approve and immediately execute a pending task |
| `/cancel <task-id>` | Cancel a task |

| `/follow` | Enable conservative owner-follow movement in Help Mode |
| `/stay` | Stop owner following |
| `/memory` | Show recent persistent owner-approved notes |
| `/remember <text>` | Save an owner-approved note while in Help Mode |
| `/help stop` | Emergency-stop Help Mode work and movement |
| `/help resume` | Resume after an emergency stop |

The owner can also send mode help, mode fight, inventory, or survival in the configured owner/party chat. Natural-language owner requests can invoke the supported AI tools, subject to the same explicit-action checks.

## Current behavior

- Help Mode blocks autonomous combat, player chasing, ender pearls, and generic held-item activation. Explicit /follow uses a bounded internal grid pathfinder to track only the configured owner within 20 blocks. It routes around known solid obstacles, refuses unknown/hazardous blocks and gaps, supports only flat or one-block steps, and never sprints.
- Inventory inspection is read-only.
- Equipment advice ranks available armor and non-combat tools by material tier. /equip <role> can equip the best available armor/tool after an explicit owner request and verifies the resulting equipment slot. Swords, bows, and shields remain Fight Mode equipment.
- Recipe planning checks registry recipes, current ingredients, and nearby crafting-table requirements. /craft executes only after an explicit owner request, selects a recipe with verifiable ingredient metadata, blocks protected/rare ingredients by default, and verifies the inventory increase. If ingredient metadata is missing or unknown, crafting fails closed. Recipes that consume recognized protected/rare ingredients are queued for explicit approval and execute automatically after `/approve <task-id>`; missing or unknown ingredient metadata still cannot be approved around.
- Tool advice recommends a suitable pickaxe, axe, shovel, or hoe based on a known block category or task.
- Nearby-world inspection is a bounded local scan of visible entities and selected block groups, not a full map.
- `/sort` sorts ordinary main-inventory stacks by category/name using an empty slot as a swap buffer, then consolidates exact matching stacks when the installed client exposes its range-transfer API. It preserves item type/metadata/NBT, never touches protected stacks, armor, potions, weapons, projectiles, or the hotbar, and refuses to start if it cannot safely buffer swaps. If range-transfer is unavailable, sorting still works but stack merging is skipped. Chest transfers and disposal require one plain stack with sufficient quantity; NBT/component-bearing variants are refused rather than matched ambiguously.
- `/transfer <deposit|withdraw> <item> <count>` queues an exact-item transfer with the nearest chest, trapped chest, or barrel. Protected valuables, gear, potions, and projectiles are refused. The task requires `/approve <task-id>`; approval immediately starts execution, and inventory count changes must verify exactly.
- `/discard <item> <count>` queues exact-count disposal for approval; execution starts automatically once approved. Protected valuables, armor, tools, weapons, projectiles, and potions are blocked. The bot verifies the exact inventory decrease.
- Inventory organization produces suggestions by default. /organize food is a separate owner-requested action that moves exactly one ordinary-food stack from the main inventory into an empty hotbar slot, never swaps with an occupied slot, never drops items, and verifies the resulting slots.
- The AI can validate and preview a blueprint of up to 512 safe blocks. Actual building is restricted to batches of 1–512 blocks, queued for explicit approval; approval immediately starts execution. Preflight refuses non-air target blocks, unknown registry entries, insufficient block stacks, targets outside 4.5-block reach, and missing placement support. Each placement is verified; a failed batch stops immediately and already placed blocks are not rolled back.
- Hunger is monitored. When enabled, Help Mode may eat common food found in the hotbar.
- Golden apples and enchanted golden apples are protected/rare items and are never automatically consumed by Help Mode.
- Potions with unknown effects, combat weapons/projectiles, dangerous buckets, and unapproved block placement are not activated by Help Mode.
- Item advice distinguishes ordinary food, rare/protected items, equipment, potions, blocks, combat items, and hazardous items. Potion advice inspects exposed legacy NBT / modern component metadata and reports recognized potion identifiers or custom effect IDs. Only an allowlist of recognized beneficial drinkable potion identifiers can be queued through /drink; use requires approval plus a separate /run command and verifies the inventory decrease. Splash/lingering potions, unknown identifiers, and unrecognized effects are never activated or thrown. Healing/regeneration potions are refused when health is already high.
- Common food in the main inventory is not moved automatically; the owner must explicitly request /organize food or ask the bot to move ordinary food to the hotbar.
- Persistent memory is stored as bounded JSONL in memory/help-memory.jsonl; only explicit owner requests create notes, and obvious credentials/secrets are rejected.
- The task planner validates permissions, supports approval/cancellation, serializes execution, and requires a verified postcondition before marking a task complete. Verified executors are wired for equipment, safe crafting, one-stack food organization, protected-stack-safe inventory sorting, approved blueprint placement, rare-ingredient crafting, chest transfers, and exact-count item disposal; approval immediately triggers execution.
- Chest transfers and exact-count item disposal require approval; execution starts automatically once approved. Crafting requires fully identified ingredients; protected/rare ingredients require approval, then execute automatically. Build placement starts automatically after its explicit approval; no second run command is required. Help Mode owner-follow uses a bounded internal grid pathfinder; it is deliberately limited to flat/one-block-step terrain and has not yet been validated on the live MineBerry server.
- The emergency stop cancels queued/active task records and releases movement controls. It cannot roll back a Minecraft action packet already sent to the server; an in-flight craft or inventory transaction may still finish.

## Configuration

Add these optional settings to .env:

```dotenv
HELP_AUTO_EAT=true
HELP_FOOD_THRESHOLD=12
```

- HELP_AUTO_EAT: automatically consume common food from the hotbar in Help Mode (default: true).
- HELP_FOOD_THRESHOLD: hunger level at or below which the bot considers eating (default: 12).

Fight Mode continues to use its existing AUTO_EAT and FOOD_THRESHOLD settings.

## Development and testing

Use Node.js 22 or newer (the installed Mineflayer fork declares that engine requirement):

```bash
npm ci
npm test
npm start
```

Automated tests cover the permission policy, task lifecycle, inventory classification, movement and sorting, equipment selection/verification, survival assessment, recipe safety and post-craft verification, potion metadata and approved use, chest transfer/disposal verification, persistent memory, world scans, blueprint validation/placement preflight, and Fight Mode regression guards. A passing CI run does not replace a live Minecraft-server test.

## Minecraft protocol compatibility

The bot now defaults to `BOT_VERSION=auto`, allowing Mineflayer to detect the advertised server/proxy protocol rather than assuming the server's maximum supported client version. The installed `@wp2508/mineflayer` fork advertises support for 26.1, 26.2, and 26.3. The owner reports that MineBerry supports clients up to 26.2 and may use ViaVersion/ViaBackwards, but the exact backend version and plugin installation are not yet independently verified. Prefer direct 26.2 support if that is the server protocol; use a 26.1 client protocol through ViaBackwards only if the server/proxy requires it and that plugin path is confirmed. See [NAVIGATION_COMPATIBILITY.md](NAVIGATION_COMPATIBILITY.md).
