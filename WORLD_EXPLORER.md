# World Explorer

World Explorer is a peaceful autonomous exploration and starter-survival mode. It does not replace Help Mode, Adventure Mode, or Fight Mode.

## When it starts

1. After the bot spawns, it waits eight seconds for the server/player list to settle.
2. If no other player is listed online, it asks in public chat whether anyone is around.
3. It waits another twelve seconds. If a player joins during that window, the probe is cancelled.
4. If the server remains empty, it automatically enters World Explorer.

## Exploration

- Uses Cloudflare Workers AI only to choose a preferred compass direction. The safe local pathfinder validates every waypoint; AI never supplies movement commands or raw coordinates.
- Explores in bounded local legs, remembers recent discoveries and failed waypoints, and abandons repeatedly blocked routes instead of looping forever.
- Uses the same navigation and obstacle safety checks as Adventure Mode.
- Eats ordinary hotbar food and pauses at critical health.
- Does not autonomously attack players or mobs, or throw ender pearls.

## Autonomous survival progression

World Explorer now shares Adventure Mode's bounded survival progression. It performs survival work between exploration legs and returns to exploring when there is no safe, useful task.

- Gathers supported tree logs, converts logs into planks and sticks, crafts and safely places a crafting table, and crafts/equips better tools when recipes and ingredients are available.
- Scans for air-exposed stone and ore blocks with safe adjacent standing positions. It can mine stone and coal with a wooden-or-better pickaxe, iron/copper/gold/redstone/lapis with a stone-or-better pickaxe, and diamond/emerald with an iron-or-better pickaxe.
- Mines one validated block per action and verifies the expected drop in inventory. It refuses blocks that are no longer exposed, diggable, reachable, or correctly equipped.
- Collects cobblestone for a furnace, crafts and safely places the furnace, and uses available coal or spare planks to smelt raw iron, gold, copper, and supported raw foods. It revisits the furnace to collect finished output.
- Upgrades pickaxes, axes, and shovels through available wooden, stone, iron, and diamond recipes. Recipe checks reuse the existing ingredient safety policy and avoid protected/rare ingredients.
- Prioritizes food safety and the resources required for the next tool tier over optional exploration.

Mining is deliberately surface/exposure limited: it does not dig shafts, tunnel blindly, or dig downward. It may mine an already exposed cave-wall ore only when the safe pathfinder can reach a valid standing position and no mob is within eight blocks; it does not excavate cave passages or attempt Nether/End progression. Diamond and emerald ore are only considered when exposed and reachable with the required pickaxe. This is a cautious survival progression, not a full end-game automation system: storage logistics, base building, enchanting, smithing/netherite, and deep mining are not included.

## When players join

A joining player is greeted through Cloudflare Workers AI. Messages receive short public-chat replies with a cooldown. Chat generation runs independently of movement, and generated messages are sanitized and blocked from sending slash commands.

## Controls and boundaries

- The emergency stop remains authoritative.
- An owner-requested switch to Help, Adventure, or Fight Mode stops World Explorer and suppresses automatic re-entry until the presence rules permit it again.
- Help Mode remains owner-directed and unchanged. Autonomous gathering, mining, crafting, and smelting are only called from Adventure and World Explorer.
- ADVENTURE_GATHERING_ENABLED=false disables autonomous gathering/mining/smelting progression in both modes; it does not disable waypoint exploration.
- The console command /world explorer status shows journey progress and the current survival equipment/crafting/smelting summary.

No new package or API key is required. World Explorer reuses the configured Cloudflare Workers AI account, token, and model.
