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
- Uses the existing safe local pathfinder to validate and follow every waypoint. AI never supplies movement commands or raw coordinates.
- Explores in bounded local legs and chooses a new direction after six reached waypoints.
- Eats ordinary hotbar food using the existing Adventure Mode survival threshold.
- Posts a short public chat update when it begins and when it starts a new journey leg.
- Does not autonomously attack players, attack mobs, or throw ender pearls.

If Cloudflare AI is unavailable, it falls back to the existing safe waypoint order. Navigation does not depend on AI availability.

## When players join

A joining player is greeted through Cloudflare Workers AI. Messages from players receive short public-chat replies, with a three-second response cooldown. Chat generation runs independently of the movement loop, so the bot continues its journey while talking.

If AI is unavailable, the bot uses short fixed replies. AI-generated chat is sanitized, limited to the Minecraft chat length, and blocked from sending slash commands.

## Controls and boundaries

- The existing emergency stop pauses movement and conversation.
- An owner-requested switch to Help, Adventure, or Fight Mode stops World Explorer and suppresses automatic re-entry until a player joins.
- Help Mode remains owner-directed and unchanged.
- The existing navigation/path safety checks remain responsible for movement; each leg is bounded to a 20-block radius from its current anchor.
- The console command `/world explorer status` shows the current phase and waypoint count.

No new package or API key is required. World Explorer reuses the configured Cloudflare Workers AI account, token, and model.
