# Companion chat grounding

Public World Explorer replies and Adventure Mode owner-chat replies pass through `validateCompanionReply` before they are sent. The guard rejects empty, multiline, command-like, oversized, and common unsupported claims about movement, completed actions, visible terrain, or private game-state details.

World Explorer no longer sends a made-up fallback greeting or an "I am still exploring" claim when Cloudflare AI fails. When AI is disabled, its greeting only says the bot is online; for normal messages it clearly says the chat AI is unavailable. If an AI reply fails the grounding guard, it is discarded rather than replaced with an invented status.

World Explorer chat sending also respects the emergency stop. Automatic public announcements describe route planning rather than claiming that movement has already begun. Owner AI requests with no final response no longer report that actions were completed.

This is a conservative text guard, not a semantic proof of every AI statement. It intentionally rejects common risky claims but cannot guarantee that every possible unsupported statement will be detected. No live MineBerry chat test was performed.
