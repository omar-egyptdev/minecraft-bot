# MineBerry Bot — Help Mode implementation plan

## Project constraints

- The bot now defaults to `BOT_VERSION=auto` and uses the installed `@wp2508/mineflayer` fork, whose current package listing advertises 26.1, 26.2, and 26.3 support. The owner reports MineBerry supports clients up to 26.2 and may use ViaVersion/ViaBackwards; confirm the actual backend/proxy protocol before enabling pathfinding or other version-sensitive actions.
- The installed `@wp2508/mineflayer` lockfile entry declares Node.js `>=22`; use Node.js 22 or newer for development and tests.

- Preserve the existing Fight Mode and its combat behavior.
- Keep the project CommonJS.
- Target the existing `@wp2508/mineflayer` dependency; do not add a competing Mineflayer/protocol package.
- Do not assume pathfinder compatibility. Verify the fork's API and Minecraft protocol support before adding navigation dependencies.
- Keep game actions behind explicit policy checks, with observable preconditions and postconditions.
- Never commit `.env`, credentials, runtime memory, logs, or generated world data.

## Feature scope

1. Smart inventory and equipment management.
2. Survival management (health, hunger, ordinary food).
3. Inventory organization and safe clutter handling.
4. Crafting assistant with recipe/ingredient checks.
5. Potion and item-use assistant with item-specific behavior.
6. Nearby-world awareness (blocks, entities, players, environment).
7. Building assistant with previewable blueprints and controlled placement.
8. Navigation and owner-follow tasks.
9. Tool/resource recommendations.
10. Persistent owner-approved memory.

## Staged delivery

### Stage 0 — Baseline and protection
- Record the current repository and runtime assumptions.
- Add real test scripts and regression checks.
- Work on a dedicated branch; do not rewrite the existing bot entry point.
- Keep Fight Mode unchanged until its boundaries are covered by tests.

### Stage 1 — Help Mode foundation (implemented; automated tests passing)
- Add isolated Help Mode modules.
- Define action permissions, approval requirements, and forbidden actions.
- Add a cancellable task lifecycle and a single task queue.
- Add a Help Mode emergency stop that releases controls and cancels pending work.
- Integrate mode switching only after the isolated foundation is tested.

### Stage 2 — Survival and inventory (inventory/equipment advice, explicit verified armor/non-combat tool equipping, item-use safety advice, and common-food survival automation implemented; transfer/sorting actions remain pending)
- Add safe inventory snapshots and item classification.
- Add equipment selection/equip verification.
- Add health/hunger monitoring and ordinary-food automation.
- Protect rare/valuable items and avoid unsafe generic item activation.

### Stage 3 — Memory and item intelligence (persistent memory, item-specific safety advice, and read-only potion metadata inspection implemented; potion consumption remains blocked)
- Add versioned, bounded, JSON-lines persistent memory.
- Validate records and handle malformed/truncated lines safely.
- Add item-specific use handlers (food, armor, potions, blocks, tools).
- Keep memory opt-in/owner-scoped and exclude secrets.

### Stage 4 — Crafting and tool advice (read-only recipe planning, tool recommendations, and guarded owner-requested crafting implemented; rare-ingredient approval remains pending)
- Discover recipes from the installed Minecraft data/runtime API.
- Check ingredients and crafting-table requirements before acting.
- Craft only requested items and verify inventory changes.
- Recommend tools/resources without inventing unavailable recipes.

### Stage 5 — World awareness and navigation (bounded nearby-world awareness implemented; navigation/pathfinding pending compatibility validation)
- Build bounded, rate-limited nearby observations.
- Distinguish players, mobs, blocks, hazards, and unknown information.
- Record the current protocol/version conflict and pathfinder compatibility gate in `NAVIGATION_COMPATIBILITY.md`; do not install or auto-load the plugin until the actual server version is confirmed and a live smoke test passes.
- Add owner-requested navigation/follow tasks with timeouts and cancellation.

### Stage 6 — Building and organization (read-only organization plan, safe one-stack food-to-hotbar move, and validated blueprint preview implemented; general sorting and block placement pending)
- Define a validated blueprint format and preview.
- Require approval before construction.
- Place blocks with range, inventory, collision, and protection checks.
- Organize inventory without dropping items by default.

### Stage 7 — Unified task planner (permission-aware queue, approval, cancellation, serialization, and verification API implemented; equipment, safe crafting, and food-organization handlers wired)
- Convert owner requests into typed tasks.
- Validate permissions and prerequisites before execution.
- Track queued, approval, execution, verification, and terminal states.
- Serialize conflicting actions and support cancellation/recovery.

### Stage 8 — Integration and release
- Run unit, integration-mock, syntax, and Fight Mode regression tests.
- Document commands, configuration, permissions, and known limitations.
- Verify a real Minecraft session manually before calling gameplay features production-ready.

## Default safety policy

- Read-only observation is allowed.
- Ordinary food may be automated when explicitly enabled.
- Equipping and other changes require an owner request or approval.
- Crafting/navigation require an owner request.
- Rare consumables, dropping items, chest transfers are implemented with exact item/count requests, protected-category refusal, explicit approval, separate execution, and inventory postcondition verification; item disposal implemented as an exact-count, approval-gated task with protected-category refusals and inventory verification; owner-follow has a conservative hazard-aware direct-movement fallback, while pathfinder integration remains pending.nd navigation remain pending.nd building require explicit approval.
- Help Mode must never attack players or mobs.
- Fight Mode remains the only mode allowed to run the existing autonomous combat loop.
- Emergency stop cancels Help Mode work and releases movement controls.

## Current implementation notes

- Stage 0 and the Help Mode foundation are implemented on the `help-mode/stage-0-baseline` branch.
- Stage 2 provides inventory snapshots, item classification, safe armor/non-combat tool recommendations and explicit verified equipping, survival assessment, and optional common-food hotbar eating. General inventory movement/sorting remains future work; the separate one-stack food-to-hotbar action is documented under Stage 6.
- Stage 3 provides bounded persistent owner-approved memory with secret filtering, plus item-specific safety advice for ordinary food, rare items, equipment, potions, blocks, combat items, and hazardous items. Potion inspection extracts available legacy NBT / modern component identifiers without activating the item; incomplete metadata and unknown effect IDs remain unknown. Potion use and other item activation beyond the existing common-food and explicit equipment handlers remain pending.
- Stage 4 provides read-only recipe planning, block/task tool recommendations, and owner-requested crafting for recipes with fully identified non-protected ingredients. Unknown recipe inputs and protected/rare ingredients fail closed; a separate rare-ingredient approval workflow remains future work.
- The first Stage 5 slice provides bounded nearby entity/block/hazard observations. Navigation and pathfinding are still pending.
- Stage 6 provides inventory organization suggestions, a bounded validated blueprint preview, and an explicit one-stack ordinary-food move into an empty hotbar slot with post-move verification. General sorting and block placement remain pending.
- Stage 7 provides a permission-aware task planner, explicit owner approval/cancellation, serialized execution, and verified completion. Verified equipment, safe crafting, and ordinary-food organization handlers are connected; navigation and building handlers remain pending.
- Stage 8 automated validation currently passes 92 tests, dependency installation (`npm ci`), and JavaScript syntax checks in GitHub Actions. No live Minecraft-server test has been performed.
- See `HELP_MODE.md` for current commands, configuration, and limitations.

## Definition of done

A stage is complete only when its tests pass, the code is integrated into the live entry point where applicable, and limitations are documented. A passing unit test is not a substitute for a live Minecraft-server test.
