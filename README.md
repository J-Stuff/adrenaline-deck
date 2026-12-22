<p align="center">
  <img src="com.jstuff.adrenaline-deck.sdPlugin/imgs/plugin/icon@2x.png" width="112" alt="">
</p>

<h1 align="center">Adrenaline Deck</h1>

<p align="center">Control AMD Adrenaline recording from a Stream Deck, with no hotkeys and live status on the keys.</p>

<p align="center">
  <img src="docs/keys/record-recording.svg" width="80" alt="Record key while recording">
  <img src="docs/keys/replay-on.svg" width="80" alt="Instant replay on">
  <img src="docs/keys/save.svg" width="80" alt="Save instant replay">
  <img src="docs/keys/screenshot.svg" width="80" alt="Screenshot">
</p>

A Stream Deck plugin that controls AMD Adrenaline's recording by directly interfacing with the driver. Allowing for seemless and responsive use.

Unofficial; not affiliated with AMD. Windows only.

## Actions

| Action | Key | Description |
|---|---|---|
| **Record** | <img src="docs/keys/record-idle.svg" width="64" alt="Idle">&nbsp;<img src="docs/keys/record-recording.svg" width="64" alt="Recording"> | Toggle recording. |
| **Instant Replay On/Off** | <img src="docs/keys/replay-on.svg" width="64" alt="On">&nbsp;<img src="docs/keys/replay-off.svg" width="64" alt="Off"> | Switches instant replay on (red) or off (grey). |
| **Save Instant Replay** | <img src="docs/keys/save.svg" width="64" alt="Ready">&nbsp;<img src="docs/keys/save-off.svg" width="64" alt="Instant replay off"> | Save replay; grey if replay recording is disabled. |
| **Screenshot** | <img src="docs/keys/screenshot.svg" width="64" alt="Screenshot"> | Take screenshot. |

Key images are transparent and their backgrounds can be configured in the Stream Deck app.

Keys will fail with an alert (⚠) if Adrenaline's recording service isn't running or doesn't accept the command.

## How it works

```mermaid
flowchart LR
  SD[Stream Deck] <--> P[Adrenaline Deck plugin]
  P -- "window messages<br>start, stop, save, toggle" --> S["AMD recording service<br>AMDRSServ.exe"]
  S -- "shared memory<br>recording, elapsed time" --> P
  G[("registry<br>instant replay setting")] --> P
```

Adrenaline's recording runs in `AMDRSServ.exe`. It has a hidden window, class `DVREventWindowClass`, title `AMD:DVR-CapturingWindow`. AMD's own command-line tool, `RSServCmd.exe` in the Adrenaline folder, sends it commands as `SendMessage(hwnd, WM_APP + n, 0, 0)`. This plugin immitates these calls from within the Stream Deck app, so no 3rd party service/client required. AMD specifically allows for these calls from unelevated apps.

| Command | Message |
|---|---|
| toggle instant replay | `0x80C8` |
| save instant replay | `0x80C9` |
| screenshot | `0x80CF` |
| start / stop recording | `0x80D1` / `0x80D2` |
| toggle mic / camera / streaming | `0x80CC` / `0x80CE` / `0x80CB` |
| save in-game replay / instant GIF | `0x8108` / `0x8109` |

There is no "toggle recording" message, so the Record key reads the status first, then sends start or stop.

Live status comes from a 16 KB shared-memory block, `70c6e001-f46b-42a1-a379-4ef61aad863a`, that the service publishes for the Adrenaline UI:

| Offset | Meaning |
|---|---|
| `+0x00` (u8) | 1 while recording |
| `+0x02` (u8) | 1 while the capture pipeline runs (instant replay and/or recording) |
| `+0x0C` (u32) | seconds since the recording started |
| `+0x34` (u16 × 2) | capture width and height |

The instant-replay setting is read from `HKCU\Software\AMD\DVR\InstantReplayEnabled`.

Windows calls are made from Node with [koffi](https://koffi.dev). The AMD-specific code is all in [src/amd/dvr.ts](src/amd/dvr.ts).

## Build and install (development)

Needs Node.js 24 or later and the Stream Deck app (7.1 or later).

```sh
npm install
npm run build                                                  # writes com.jstuff.adrenaline-deck.sdPlugin/bin/
npx streamdeck link com.jstuff.adrenaline-deck.sdPlugin        # once; then restart the Stream Deck app
```

After that, `npm run watch` can rebuild and restart the plugin while making live changes. `npm run pack` makes an installable `.streamDeckPlugin` file in `dist/`.

To attach a debugger, add `"Debug": "enabled"` under `Nodejs` in the manifest (off by default).

### Local AMD debugging (CLI)

```sh
npm run status                          # print what the plugin sees
npm run status -- --watch               # print status every second
npm run status -- send saveInstantReplay  # send a command from DvrCommand
```

### Icons

All images come from `scripts/icons.mjs`, so they share one style: an 8 px line, every symbol centred, white for ready, red for record and live states, grey for off. Key images have transparent backgrounds, so they sit on the configured background colour in the Steam Deck app (black by default). The script also writes `src/actions/record-frames.ts`, the flashing recording frames the plugin draws at runtime. It also writes the README previews in `docs/keys/`, which show each key on black. Edit the script and run `npm run icons` to regenerate everything. The plugin icon has to be a PNG; the script renders it with a healdess browser from the host OS (Chromium/Firefox).

## Releasing

The version lives in `package.json` (`X.Y.Z`). The manifest needs four numbers, so it gets `X.Y.Z.0`; `scripts/version.mjs` keeps the two in step. Don't edit either version by hand.

1. Bump the version. This updates `package.json`, `package-lock.json` and the manifest, commits them as `Release vX.Y.Z` and tags `vX.Y.Z`:
   ```sh
   npm version patch    # or minor / major
   git push --follow-tags
   ```
2. Publish a GitHub release for that tag (on GitHub, or `gh release create vX.Y.Z --generate-notes`).
3. The [Release package](.github/workflows/release.yml) workflow builds the plugin from a clean checkout on Windows: it checks that the tag matches the version, then installs the locked dependencies, builds, validates and packs. It attaches `com.jstuff.adrenaline-deck.streamDeckPlugin` and its `.sha256` checksum to the release. That file is the one uploaded to the Elgato Marketplace.

The workflow also records signed build provenance, so anyone can check that a release file was built by this workflow from the tagged commit:

```sh
gh attestation verify com.jstuff.adrenaline-deck.streamDeckPlugin --repo J-Stuff/adrenaline-deck
```

To try the build without releasing, run the workflow by hand from the Actions tab. The package is then kept as a workflow artifact instead.

## Adrenaline breaking changes

The message numbers and offsets were found on Adrenaline 26.20 (driver 32.0.32031) by reverse engineering, AMD may change these in a future driver update.

- **Commands**: `RSServCmd.exe` builds its command table with code like `lea rdx, [L"save_ir"]` … `mov dword [slot], 0x80C9`. Find those pairs again to get the new numbers.
- **Status**: if the section name changed, list named `Section` objects in `\Sessions\<n>\BaseNamedObjects` and look for a small (16 KB) GUID-named one. Snapshot it, toggle instant replay or start a recording, and diff.

## License

MIT, see [LICENSE](LICENSE).

Not affiliated with or endorsed by AMD or Elgato. AMD, Radeon and Adrenaline are trademarks of Advanced Micro Devices, Inc.; Stream Deck is a trademark of Corsair Memory, Inc.
