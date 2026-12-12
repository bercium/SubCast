# Contributing to SubCast

Report the operating system, VLC version and architecture, installation method, Cast receiver model, file container, subtitle format, audio codec and steps to reproduce. Try the generated demo to help separate a media problem from a connection problem. Please remove private paths, device names, network addresses, session URLs and unrelated log entries before posting. Do not upload movies or subtitle files you cannot share.

## Project map

| File | Responsibility |
| --- | --- |
| `src/subcast.lua` | VLC menu, TV and subtitle selection, playback events, native delay and seeking |
| `src/discover.cjs` | Cast receiver discovery over mDNS |
| `src/launch.cjs` | Local session server, file picker, FFmpeg and HLS sections |
| `src/timing.srt` | Timing-only subtitle track for VLC's native delay controls |
| `src/prepare.cjs` | Local dependency setup, checksums and sample generation |
| `src/platform.cjs` | User data directories, FFmpeg checks and the macOS/Linux launcher |
| `src/install.cjs` | Per-user installation, verification and removal |

The installed helper handles one cast. VLC sends it file paths during setup and receives a random local playback URL. The duration determines the HLS section map. Each section carries an updated MPEG-TS service table version. VLC 3 reports metadata changes and the extension checks the input's current subtitle delay. FFmpeg shifts the rendering clock around the subtitle filter, leaving the source files untouched. Only an explicit seek or jump should change playback position.

Keep VLC descriptor loading free of top-level standard library calls. The extension menu scanner runs in a restricted Lua state. Keep media paths out of command strings. Keep the helper bound to loopback and the test receiver restricted to 127.0.0.1.

## Setup and tests

Run `npm test` on any supported platform for the offline unit tests. Follow the [installation guide](README.md) for prerequisites.

### Linux and macOS

Run `node tests/desktop.cjs` with VLC 3 at `/usr/bin/vlc` or `/Applications/VLC.app/Contents/MacOS/VLC`. The test uses an isolated home under `test-output`, installs twice, runs the installed extension in VLC's Lua interface and removes it. It checks generated video, audio and a timing change over loopback. It does not exercise the graphical interface, network discovery or a physical TV.

### Windows

Use Windows x64, VLC 3.0.24 x64 in Program Files, Node.js x64 with npm, and 64-bit Python 3.10 or newer for integration tests. Run these commands from the project root in PowerShell.

```powershell
npm test
.\Prepare.ps1
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install cryptography
.\.venv\Scripts\python.exe tests\metadata.py
.\.venv\Scripts\python.exe tests\overlay.py
.\.venv\Scripts\python.exe tests\seek.py
```

The Node tests run offline. The one-time preparation script downloads dependencies and creates an isolated VLC runtime. It stops if the runtime already exists. After editing the extension, refresh the portable copy with `Copy-Item src\subcast.lua runtime\portable\lua\extensions\subcast.lua`. Use **Start SubCast.cmd** to launch this player, or **Try SubCast.cmd** to open the demo paused.

The Python tests create synthetic media and local logs in `test-output`. Allow a few hundred MB of free space. Run them sequentially with port 18010 free. A real TV is unnecessary.

- `metadata.py` checks recurring media metadata events in the local libVLC runtime.
- `overlay.py` checks timed caption pixels and audio with local file sinks and a loopback Cast receiver.
- `seek.py` exercises native G/H actions, changes the delay during playback, compares captions against visible timing markers in the same receiver response and tests jumps in both directions. The headless harness calls the Lua event handlers in place of the Qt interface.
- Append `--installed` to the last two tests to load the installed scripts inside the isolated test player. Install the current build first.

### Manual checks on each platform

Open the generated sample in normal VLC, use **SubCast - Cast with subtitles** and cast to a receiver you control. Check **Browse...** with a separate SRT. Check later captions after changing G/H (H/J on macOS). Verify that only an explicit jump reloads playback. Confirm that Stop ends the session and normal local playback still works.

## Experimental native renderer

`Build.ps1`, `src/subcast.c` and `src/libvlccore.def` are an optional renderer prototype. The build downloads pinned Zig and VLC source archives and creates an unsigned DLL in `plugin`. The normal installer does not install this DLL. Its renderer behavior and external SRT support are unverified. Keep platform security protections enabled.

## Pull requests

Include the issue, behavior change, tests run and any unverified hardware assumptions. Keep build artifacts, downloaded dependencies, local configuration and test media out of commits. Contributions should be compatible with GPL-3.0-or-later.
