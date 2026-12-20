# Autonomous mob combat

Mob combat is handled locally by a small deterministic policy module. It does not
call the language model and does not add another timer or polling loop.

## Behaviour

- **Help Mode:** defends against nearby known hostile mobs. It does not hunt
  passive animals, and queued owner work remains owner-directed.
- **Adventure and World Explorer:** defend against nearby hostile mobs and may
  hunt cows, pigs, sheep, chickens, or rabbits when hunger is low and no usable
  food is present in inventory.
- Known hostile mobs are prioritized over food targets. Unknown entity names,
  players, villagers, and pets are not selected.
- Creepers are treated as explosive threats and are never approached for melee.
- At critical health the bot does not initiate a fight; existing mode recovery
  and safe-return behaviour remains in control.
- Mob approach reuses the existing bounded safe-path planner rather than
  sprinting directly through unknown terrain.
- The best available hotbar sword is selected by the existing combat utility.

Food hunting is deliberately conservative: it is not a general-purpose animal
slaughter loop and is disabled while usable food is already in inventory.

## Configuration

All options are optional environment variables:

| Variable | Default | Purpose |
| --- | ---: | --- |
| `MOB_DEFENSE_ENABLED` | `true` | Enable defensive mob combat in Help, Adventure, and World Explorer |
| `MOB_HUNTING_ENABLED` | `true` | Enable passive-animal food hunting in Adventure and World Explorer |
| `MOB_HUNT_FOOD_THRESHOLD` | `12` | Start hunting at or below this hunger level |
| `MOB_HUNT_RANGE` | `12` | Maximum distance to consider food animals |
| `MOB_DEFENSE_RANGE` | `7` | Maximum distance to respond to known hostile mobs |
| `MOB_COMBAT_MIN_HEALTH` | `9` | Do not engage mobs below this health level |

Set either feature to `false` to disable it. These settings do not change
manual keyboard control or player-combat rules.
