# World Explorer

World Explorer is an automatic, peaceful exploration mode. It does not replace Help Mode, Adventure Mode, or Fight Mode.

## When it starts

1. After the bot spawns, it waits eight seconds for the server/player list to settle.
2. If no other player is listed online, it asks in public chat: "Is anyone here? If nobody is around, I will head out and explore."
3. It waits another twelve seconds. If a player joins during that window, the probe is cancelled and the bot stays available.
4. If the server remains empty, the bot automatically enters World Explorer.

A player already online prevents the initial probe from starting. After the last player leaves, the bot waits before asking again.

## What it does

- Uses Cloudflare Workers AI to choose a preferred compass direction from a small nearby-world snapshot.
- Uses the existing safe local pathfinder to validate and follow every waypoint. AI never supplies movement commands or raw coordinates. The planner tries alternate candidates when one route is blocked and samples the full 20-block survey radius, including an outer ring, rather than concentrating every candidate within 12 blocks.
- Explores in bounded local legs and chooses a new direction after six reached waypoints.
- Keeps a bounded rolling history of 64 discoveries and 32 failed locations across journey legs and process restarts for the same configured server, avoiding recently explored horizontal positions even after re-anchoring.
- Uses the existing stuck-recovery movement routine; after three completed recovery attempts on one waypoint, it abandons and remembers that location instead of looping indefinitely.
- Eats ordinary hotbar food using the existing Adventure Mode survival threshold.
- Pauses movement at critical health and only resumes after health has recovered, rather than continuing to explore while close to death.
- Posts a short public chat update when it begins and when it starts a new journey leg.
- Does not autonomously attack players, attack mobs, or throw ender pearls.

If Cloudflare AI is unavailable, it falls back to the existing safe waypoint order. AI direction output is accepted only as valid JSON containing one of the eight compass directions. AI planning never pauses movement while waiting for a response, and navigation does not depend on AI availability.

## When players join

A joining player is greeted through Cloudflare Workers AI. Messages from players receive short public-chat replies, with a three-second response cooldown. Chat generation runs independently of the movement loop, so the bot continues its journey while talking.

If AI is unavailable, the bot uses short fixed replies. AI-generated chat is sanitized, limited to the Minecraft chat length, and blocked from sending slash commands.

## Controls and boundaries

- The existing emergency stop pauses movement and conversation.
- An owner-requested switch to Help, Adventure, or Fight Mode stops World Explorer and suppresses automatic re-entry until a player joins. Manual mode choices made before the first journey also suppress automatic activation.
- Help Mode remains owner-directed and unchanged.
- The existing navigation/path safety checks remain responsible for movement; each leg is bounded to a 20-block radius from its current anchor.
- Player join/leave events update the presence state. When the last player leaves outside World Explorer, a fresh question is scheduled after the cooldown; while already exploring, the bot simply continues its journey alone.
- The console command `/world explorer status` shows the current phase, journey progress, recent discoveries, failed locations, and known online-player count.

No new package or API key is required. World Explorer reuses the configured Cloudflare Workers AI account, token, and model.
