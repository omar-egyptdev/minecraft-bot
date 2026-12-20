# Owner identity and protection

The bot recognizes the Minecraft account `omarreat7815` as its owner by default.

## Configuration

- `BOT_OWNER`: optional override for a different owner username. If unset or blank, the default owner is used.
- `OWNER_PROTECTED`: defaults to `true`. The owner is protected from player-combat targeting.
- The existing explicit owner fight command remains the only intentional runtime opt-in to owner-versus-bot combat.

Owner matching is case-insensitive. The owner identity is used for owner lookup, normal chat command recognition, and protected-player checks.

This is username-based authorization and assumes the server authenticates player identities. Do not use this mechanism as a substitute for server-side account security.
