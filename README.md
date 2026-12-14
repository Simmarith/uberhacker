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
- **Online Hub & `#lounge`**: Live online count, public lobby browser (both waiting and in-progress rooms), **Quick Play**, **LFG status**, clickable **#lounge room invites**, and shareable `?room=CODE` direct invite links.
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

## License

MIT
