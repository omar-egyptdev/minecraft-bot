# MineBerry Bot — Help Mode implementation plan

## Project constraints

- Preserve existing Fight Mode and its combat behavior.
- Keep the project CommonJS and use the installed @wp2508/mineflayer fork.
- Default BOT_VERSION=auto; the exact MineBerry backend/proxy protocol and ViaVersion/ViaBackwards installation remain unverified.
- Do not add or auto-load pathfinding dependencies until compatibility with the fork and the live server is tested.
- Keep game actions behind explicit owner intent, approval where required, and observable postconditions.
- Never commit .env, credentials, runtime memory, logs, or generated world data.

## Feature scope

1. Inventory/equipment management and safe organization.
2. Survival monitoring and ordinary-food automation.
3. Recipe planning, safe crafting, and rare-ingredient approval.
4. Potion metadata inspection without unsafe generic activation.
5. Bounded nearby-world awareness.
6. Validated blueprint preview and approved block placement.
7. Owner-follow navigation with a bounded internal grid pathfinder; third-party pathfinder plugin integration remains gated.
8. Approved chest transfers and exact-count item disposal.
9. Tool/resource recommendations.
10. Persistent owner-approved memory.

## Staged delivery

### Stage 0 — Baseline and protection (implemented)
- Dedicated feature branch and regression tests.
- Fight Mode remains the startup default.
- CommonJS structure and runtime assumptions documented.

### Stage 1 — Help Mode foundation (implemented)
- Isolated Help Mode modules and permission policy.
- Serialized task queue, approval/cancellation, verification, and emergency stop.
- Mode switching integrated without replacing Fight Mode.

### Stage 2 — Survival, inventory, and organization (implemented; live gameplay validation pending)
- Inventory snapshots, item classification, equipment recommendations, and explicit verified equipment changes.
- Survival assessment and optional common-food automation.
- Read-only organization plan, one-stack ordinary-food hotbar move, protected-stack-safe main-inventory sorting, and exact-identity stack consolidation when the client range-transfer API is available.
- Exact-count chest transfers through approval, then automatic execution.
- Exact-count item disposal through approval, then automatic execution; protected items, ambiguous NBT/component variants, and dangerous categories are refused.

### Stage 3 — Memory and item intelligence (implemented; conservative approved potion use enabled)
- Bounded JSONL owner-approved memory with malformed-record handling and secret filtering.
- Item-specific safety advice.
- Read-only potion metadata extraction from exposed NBT/components. A conservative beneficial drinkable-potion allowlist supports explicit approval followed by automatic execution; splash/lingering and unknown effects remain blocked.

### Stage 4 — Crafting and tool advice (implemented; live validation pending)
- Registry-based recipe planning and crafting-table checks.
- Safe crafting only with fully identified, non-protected ingredients.
- Protected/rare ingredients enter an approval queue and execute automatically once approved.
- Missing/unknown recipe input metadata always fails closed.
- Block/task tool recommendations.

### Stage 5 — World awareness and navigation (bounded awareness and internal grid pathfinding implemented)
- Bounded nearby entity/block/hazard scans.
- Explicit /follow uses a bounded internal grid pathfinder for the configured owner within a 20-block leash.
- The planner routes around known obstacles, refuses unknown/hazardous footing and gaps, supports flat or one-block steps, and never sprints.
- Third-party pathfinder plugin integration remains disabled; live MineBerry validation is still required.

### Stage 6 — Building (preview and guarded placement implemented; live validation pending)
- Blueprint validation and inventory preview.
- Blueprints and build batches limited to 512 blocks.
- Explicit approval followed by automatic execution.
- Preflight rejects non-air targets, unknown registry entries, insufficient materials, out-of-range targets, and missing placement support.
- Every placed block is verified; a failed batch stops immediately and already placed blocks are not automatically rolled back.

### Stage 7 — Unified task planner (implemented)
- Typed tasks, permission checks, approval/cancellation, serialized execution, emergency stop, and postcondition verification.
- Verified handlers for equipment, safe/rare-approved crafting, food organization, inventory sorting, blueprint placement, chest transfers, and item disposal.

### Stage 8 — Integration and release (automated validation passing; live server test pending)
- GitHub Actions validates dependency installation, automated tests, and JavaScript syntax.
- Latest GitHub Actions run: 120 tests passed, 0 failed; dependency installation and JavaScript syntax checks passed.
- A real MineBerry session must still be tested before declaring gameplay features production-ready. Approved queued tasks now start automatically; no separate run command is required.

## Default safety policy

- Read-only observation is allowed.
- Common food may be automated when explicitly enabled.
- Equipment changes require an owner request.
- Safe crafting requires an owner request; protected/rare ingredients require task approval, then execute automatically.
- Blueprint placement, chest transfers, and item disposal require task approval, then execute automatically.
- Chest transfers and disposal require exact item names and counts; protected valuables, gear, potions, and projectiles are refused.
- Unknown item/recipe metadata fails closed.
- Help Mode never attacks players or mobs and does not use generic held-item activation.
- Fight Mode remains the only mode allowed to run the existing autonomous combat loop.
- Emergency stop cancels queued Help Mode work and releases movement controls. It cannot reverse a Minecraft action packet already sent.

## Current validation status

- Automated tests: 120 passed, 0 failed in GitHub Actions.
- Dependency installation and JavaScript syntax checks passed.
- No live MineBerry server test has been performed.
- See HELP_MODE.md and NAVIGATION_COMPATIBILITY.md for commands and compatibility limitations.

## Definition of done

A stage is complete only when its tests pass, code is integrated into the entry point where applicable, and limitations are documented. A passing unit test is not a substitute for a live Minecraft-server test.
