# Navigation compatibility gate

## Current dependency and version evidence

- The bot currently depends on `@wp2508/mineflayer` `^4.42.10`.
- The package README for the installed fork release lists support for Minecraft 26.1, 26.2, and 26.3 (as well as older releases). This is distinct from upstream PrismarineJS Mineflayer's support schedule.
- The runtime now defaults to Mineflayer protocol auto-detection (`BOT_VERSION=auto`); set `BOT_VERSION` only when the proxy/server requires a specific client protocol. Do not infer the exact backend version from its maximum supported client version.
- The upstream `mineflayer-pathfinder` integration documented by Mineflayer uses `bot.loadPlugin(pathfinder)`, `new Movements(bot)`, goals such as `GoalNear`, and `bot.pathfinder.setGoal()` / `goto()`.
- The public npm listing shows `mineflayer-pathfinder` 2.4.5, published several years before the current fork release. Its general Mineflayer API does not establish compatibility with this fork's 26.x protocol work.

## MineBerry version strategy

The owner reports that MineBerry runs up to Java 26.2 and may use ViaVersion/ViaBackwards. The installed `@wp2508/mineflayer` fork package advertises direct 26.2 support, so the preferred first test is the exact detected server/proxy version without translation. If the network actually requires a 26.1 client protocol to enter a 26.2 backend, ViaBackwards must be confirmed as installed and updated on the relevant proxy/backend; its presence is not yet verified. ViaVersion generally permits newer clients on older servers, while ViaBackwards is the companion for older clients on newer servers.

## Decision

Do not add or auto-load `mineflayer-pathfinder` yet. A successful package install or a mocked unit test would not prove that the plugin can pathfind safely on the actual MineBerry server version.

## Required checks before enabling navigation

1. Confirm the actual MineBerry server Minecraft version and protocol from the server ping/handshake; the phrase “runs up to 26.2” may describe the supported client range rather than the backend's exact version.
2. Install the candidate pathfinder only on the isolated development branch.
3. Verify the plugin loads against the exact installed `@wp2508/mineflayer` version.
4. Run a live smoke test on a safe, disposable area: short walk, obstacle avoidance, stop, timeout, and cancellation.
5. Configure movement generation with block breaking and block placement disabled for Help Mode.
6. Verify that emergency stop halts the pathfinder and that Fight Mode's existing movement/combat behavior is unchanged.

The bot now includes a bounded internal block-grid pathfinder for explicit Help Mode owner-follow. It only uses known walkable blocks, routes around known obstacles, supports flat ground and one-block steps, refuses hazards/unknown chunks/gaps, and has a 20-block leash. It does not use the third-party mineflayer-pathfinder plugin. The internal planner still needs a live MineBerry smoke test before being treated as production-ready.

## References

- Mineflayer fork package (lists 26.1–26.3 support): https://www.npmjs.com/package/@wp2508/mineflayer
- ViaVersion/ViaBackwards version direction: https://github.com/ViaVersion/ViaVersion
- Pathfinder package and API: https://www.npmjs.com/package/mineflayer-pathfinder
- Upstream Mineflayer API: https://github.com/PrismarineJS/mineflayer/blob/master/docs/api.md
