# MineBerry chat recognition

The bot accepts owner commands from two distinct sources:

- Mineflayer's structured `chat` event, where the sender username is supplied separately from the message. This is the authoritative path for normal player chat.
- Server-rendered `messagestr` lines that begin with the configured owner username, optionally preceded by bracketed rank tags. The parser also accepts the known `Party > owner: message` layout.

The formatted-line parser is anchored at the start of the line. A different player mentioning the owner's name inside their own message cannot issue an owner command.

Party invitations are accepted only when the complete server-rendered line is an owner-attributed `owner invited you to a party` announcement. The bot no longer searches for that phrase anywhere inside arbitrary chat text.

When the owner speaks or joins during World Explorer, owner commands are handled without also generating a public AI companion reply or automatic greeting. Other players retain the existing World Explorer conversation behavior.

The parser strips legacy and extended hexadecimal Minecraft formatting codes, rejects multiline/oversized commands, and is covered by focused regression tests. The exact live MineBerry message layout still needs confirmation from a real server chat capture; no live server was accessed for this change.
