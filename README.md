# uberhacker

A multiplayer fake-"hacking" party game. Spin up the server on one machine,
your friends connect from their browsers (or battle **CPU bots** solo / in small groups),
everyone joins a **gameroom**, and you race through "computer-y" challenges on a live cyberdeck desktop.
Each round everyone gets the **same** challenges — **first to solve scores the point**. First player to the
target score wins.

Look like all those ridiculous hackers on TV. (Except Mr. Robot.)

## What's Inside

- **13 Hacker Challenges** across Reflex, Security, Crypto, Network, and Math:
  - `Fast Type` — live character-by-character terminal typing race
  - `Hex Breach` — find & click target hex bytes in a memory matrix
  - `Cipher Shift` — rotate a Caesar ROT decoder until intercepted ciphertext snaps into English
  - `Port Knock` — dial and knock target ports on a safe-style rotary dial
  - `Git Re-Parent` — drag `HEAD` (or double-click) onto the matching SHA prefix
  - `Phish Hunter` — inspect and report the spoofed email sender domain
  - `Packet Sniffer` — identify exfiltration, scans, DNS tunnels, or C2 beacons
  - `Access Control` — choose the least-privilege policy with the right scope
  - `Hash Hunt` — match a SHA-256 digest against its fingerprint
  - `Base Convert` — hex ↔ dec and bin → dec conversions
  - `Network Addr` & `Broadcast Addr` — calculate IP/CIDR subnet addresses
  - `Bitwise XOR` — decimal XOR computation
- **CPU Opponents**: Add up to 5 bots (`Script Kiddie`, `Netrunner`, `Zero-Day`) with challenge-aware solve timing and occasional banter — or launch **Solo vs CPUs** in one click.
- **Online Hub** includes a live online count, public lobby browser, **Quick Play**, **LFG status**, and shareable `?room=CODE` direct invite links.
- **Visual Game Mix Picker**: One-click curated playlists (`Party Mix`, `Full Cyberdeck`, `Tactile & Reflex`, `SOC Analyst`, `Sysadmin Math`), category filters, a unified card grid with live guest sync, and on-demand per-game tuning drawers.
- **Cyberdeck Polish**: 4 CRT phosphor themes (`Matrix`, `Amber`, `Ice`, `Synth`), procedural Web Audio SFX (with mute toggle), animated desktop canvas, live breach feed, combo streaks, Programmer `calc.exe` (`DEC`/`HEX`/`BIN` + `XOR`/`AND`/`OR`), window tiling, and post-match **Mission Debrief** stats.

## Stack

- **Server** — Node + Express + [socket.io](https://socket.io) (`server/`)
- **Client** — Vite + React + socket.io-client (`client/`)

The server serves the built client and the websocket on the **same port**, so
friends just hit one URL.

## Run it

Requires Node 18+ (the server uses `node --watch` in dev).

```sh
# 1. install deps for both server and client
npm run install:all

# 2. build the client and start the server (serves everything on :3000)
npm start
```

Then open `http://<your-machine-ip>:3000`. Change the port with `PORT=4000 npm start`.

## Develop

```sh
npm run dev:server   # node --watch on :3000
npm run dev:client   # vite dev server on :5173
```

## Room chat and moderation

Chat stays within the current room, including during a match. The server checks messages before broadcasting them or adding them to the room’s 60-message history. Only the sender sees a rejection notice. Disallowed handles appear under a temporary name.

Moderation runs locally with [Obscenity](https://github.com/jo3-l/obscenity) and the USPS suffix data in [street-types](https://github.com/tjmehta/street-types). It checks for English slurs and profanity, abusive phrases, common postal addresses, email addresses, phone numbers, links, scams, and spam. Set `CHAT_BLOCKLIST` to a comma-separated list of additional English words or phrases before starting the server. No chat text goes to a moderation service.

Messages are limited to 240 characters, four per 10 seconds and 12 per minute per connection. The server masks offensive words before sending a message. Censored messages do not earn achievements. The fourth message matching the slur rules or operator-blocked terms within a rolling minute triggers a 30-second chat mute. Ordinary profanity, duplicate attempts and privacy rejections do not add strikes. Filters can misread ordinary conversation and miss disguised text or unfamiliar address formats. Keep personal details out of chat.

## Achievements and portable saves

Open the trophy button on the home screen or in a lobby to see progress, equip rewards, or export a JWT file. Import on the home screen to replace the current profile. Career, Social, Mastery, and Rivals each show five tracks. Practice solves count only toward Warm-up. Accepted room chat counts once per UTC day. Multiplayer regular counts days when you clear a challenge with another human in the room. Existing saves keep credit from the retired global chat track. A post-match “GG” or “good game” also counts toward Good sport once per UTC day. Saves contain counts and dates, without chat text or other players’ details.

The browser stores the server-signed JWT under `uberhacker.save`. It includes achievements, equipment, stats, handle, theme, sound preference, and saved lobby presets. The first connection migrates older local settings. The file is readable and transferable. Anyone with a copy can restore that snapshot on a server using the same key. Older saves remain valid and progress from multiple tabs or devices does not merge.

Set `SAVE_SECRET` to a persistent high-entropy value shared by all replicas, or let the server generate a random 32-byte key in `server/data/save.key` on first startup. Docker declares `/app/server/data` as a volume. Mount a named volume there for persistence across container removal and recreation. Back up the key privately. Losing or changing it invalidates existing saves. A failed automatic restore keeps the rejected token in `uberhacker.save.rejected`.

After installing both client and server dependencies, run `node --test server/test/*.test.js` from the repository root.

## License

MIT
