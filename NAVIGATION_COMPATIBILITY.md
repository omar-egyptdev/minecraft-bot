# Navigation compatibility gate

## Current dependency and version evidence

- The bot currently depends on `@wp2508/mineflayer` `^4.42.10`.
- The package README describes this as a Mineflayer fork adding Minecraft 26.3 support and lists support from Minecraft 1.8 through 26.3.
- The source currently contains conflicting version assumptions: its header says Java 1.8.9, while the runtime default and AI prompt use 26.3. Do not infer the actual server version from either one.
- The upstream `mineflayer-pathfinder` integration documented by Mineflayer uses `bot.loadPlugin(pathfinder)`, `new Movements(bot)`, goals such as `GoalNear`, and `bot.pathfinder.setGoal()` / `goto()`.
- The public npm listing shows `mineflayer-pathfinder` 2.4.5, published several years before the current fork release. Its general Mineflayer API does not establish compatibility with this fork's 26.x protocol work.

## Decision

Do not add or auto-load `mineflayer-pathfinder` yet. A successful package install or a mocked unit test would not prove that the plugin can pathfind safely on the actual MineBerry server version.

## Required checks before enabling navigation

1. Confirm the actual MineBerry server Minecraft version and protocol.
2. Install the candidate pathfinder only on the isolated development branch.
3. Verify the plugin loads against the exact installed `@wp2508/mineflayer` version.
4. Run a live smoke test on a safe, disposable area: short walk, obstacle avoidance, stop, timeout, and cancellation.
5. Configure movement generation with block breaking and block placement disabled for Help Mode.
6. Verify that emergency stop halts the pathfinder and that Fight Mode's existing movement/combat behavior is unchanged.

Until these checks pass, Help Mode navigation remains disabled. The existing bounded nearby-world inspection and owner-follow state are not a substitute for collision-aware pathfinding.

## References

- Mineflayer fork package: https://www.npmjs.com/package/@wp2508/mineflayer
- Pathfinder package and API: https://www.npmjs.com/package/mineflayer-pathfinder
- Upstream Mineflayer API: https://github.com/PrismarineJS/mineflayer/blob/master/docs/api.md
