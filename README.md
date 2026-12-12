# SubCast for VLC

Cast a local movie from VLC for Windows with the subtitles burned into the video. The receiver gets the captions as part of the picture, even when it cannot read the original subtitle file. The movie and subtitle files stay unchanged.

**Tested with VLC 3.0.24 x64 on Windows using a local Cast receiver simulator.** Physical TV compatibility can vary. This is an independent project.

## Install

1. Install [VLC 3 for Windows](https://www.videolan.org/vlc/download-windows.html) and [Node.js LTS](https://nodejs.org/en/download) for Windows x64. Use Node.js 20 or newer with npm in the default `C:\Program Files\nodejs` folder.
2. [Download the source ZIP](https://github.com/bercium/SubCast/archive/refs/heads/main.zip) and extract it to a writable folder, or run `git clone https://github.com/bercium/SubCast.git`.
3. Close VLC and double-click **Install SubCast.cmd**. The first run needs internet access and Windows' built-in `curl.exe` and `tar.exe`. No Python or compiler is required for normal use.
4. Open VLC normally. Look for **View → SubCast - Cast with subtitles**.

The installer uses the npm lock file, downloads the Windows wheel for [imageio-ffmpeg 0.6.0](https://pypi.org/project/imageio-ffmpeg/0.6.0/), verifies SHA-256 hashes for the wheel and FFmpeg executable, and generates a one-minute demo locally. Neither VLC nor FFmpeg binaries are included in this repository.

## Cast a movie

1. Open a movie in VLC. For a first test, open [the sample folder](sample) and play the generated `SubCast.mp4`. Its audio is silent.
2. Leave **Playback → Renderer** on **Local**. Select the audio track you want. You can pause at a starting point.
3. Open **View → SubCast - Cast with subtitles** and choose the TV.
4. Check the subtitle selection below, then click **Cast**. Use VLC’s Stop button to finish.

| Subtitle source | What to select |
| --- | --- |
| Separate SRT | Check **Subtitle file** or click **Browse...**. You can paste a full path. A file entered here takes priority. |
| Embedded track | Choose **Subtitle → Sub Track** before opening SubCast. Clear the file field. |

SubCast looks for `Movie.srt` next to `Movie.mp4`. It can also suggest a matching SRT from the last file dialog saved by VLC on exit. Check the suggestion before casting. **Subtitle → Add Subtitle File** alone may leave the SubCast field blank because VLC 3 does not expose that path to the extension.

## Adjust subtitles while watching

With a separate SRT and a movie of known length, focus VLC and use its default Windows shortcuts.

| If the captions are… | Press | Effect per press |
| --- | --- | --- |
| Late | **G** | Show 50 ms earlier |
| Early | **H** | Show 50 ms later |

For an exact offset, use **Tools → Track Synchronization → Subtitle track synchronization** in seconds. Leave the SubCast timing track selected. It enables VLC's native shortcuts and contains no visible captions.

SubCast checks the delay at video section boundaries and uses it for upcoming sections. **Keep playing.** Video already encoded or buffered on the TV keeps its previous timing. Allow several seconds for changes to appear. Low-bitrate videos and large receiver buffers can take longer. Large negative adjustments can briefly affect playback as VLC adjusts its audio and video clock.

**View → SubCast - Cast with subtitles → Timing and jump** also lets you enter a delay in milliseconds. Use **Apply** to update future sections, or **Reset** then **Apply** to restore zero delay. Close the dialog when done. Choosing **Deactivate** turns off automatic timing updates.

## Seek

Drag VLC's seek bar or use **Timing and jump** to enter a time such as `0:42:30` and click **Jump**. Jump also applies the displayed delay. Playback starts near a 3.2-second section boundary and may need to buffer. VLC’s clock and slider can show an incorrect position after a jump. To change tracks, stop and reopen the original file locally.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| SubCast is missing | Fully exit VLC and reopen it. Check the installer output and the extension path below. |
| No TV appears | Put both devices on the same local network. Try **Scan again** or enter the receiver's IPv4 address. Manual entry uses TCP port 8009. |
| Blank TV or no sound | Check **Renderer → Local**, the selected SRT, and the audio track. The TV needs access to VLC on TCP port 18010 on the PC. Try the demo to isolate a movie-specific problem. |
| Captions look wrong | Prefer UTF-8 SRT. Confirm the file matches the movie's edition. ASS, SSA and VTT are accepted but less tested. |
| Delay changes seem slow | Wait for buffered video to play. Check the native timing track is active. If needed, use **Timing and jump → Apply**. |
| Seeking is unavailable | The video needs a known duration. For continuous streams, set the start time and delay before casting. |
| Playback stalls | Encoding runs on the PC and can be demanding at high resolutions. After a long pause, reopen the movie and cast again. |

## How it works

The Lua extension adds a View menu entry. For a separate file the Node.js helper runs FFmpeg on demand and serves H.264 video with stereo AAC when audio is present. VLC reads the session-specific URL on `127.0.0.1` and sends the stream to the TV through VLC's Chromecast output. Videos of known duration use an HLS playlist so the PC can render just the sections requested. Embedded subtitles use VLC's own transcoder. Their timing behavior differs from external SRT files.

External video formats include MP4, MOV, AVI, M4V, MKV, WebM, TS, M2TS, MPG, MPEG and WMV on local drives. Burned captions cannot be switched off on the TV.

Use a trusted local network. SubCast discovers receivers over mDNS. The TV connects to VLC over the LAN. No external conversion service is involved. The helper starts on demand and exits after 20 minutes without section requests. Diagnostic logs can include media paths, private network addresses and temporary playback URLs. Redact them before sharing.

## Update or remove

Keep the checkout for the installer and uninstaller. Normal playback runs from your Windows profile.

- **Update** by closing VLC, getting the latest source and running **Install SubCast.cmd** again. If the dependency lock file changed, run `npm ci --ignore-scripts` in the project folder first.
- **Remove** by closing VLC and running **Uninstall SubCast.cmd**. The installer checks recorded file hashes before replacing or removing files. If you edited a managed file, preserve your changes and restore the installed version first.

The extension lives at `%APPDATA%\vlc\lua\extensions\subcast.lua`. The timing track, helper and dependencies live under `%LOCALAPPDATA%\SubCast`. VLC program files and preferences stay unchanged. Resetting the VLC profile may remove the menu entry.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for portable setup, local receiver tests and the experimental native renderer. No TV is needed to run the automated tests.

## License

SubCast source is licensed under the [GNU General Public License, version 3 or later](LICENSE) (GPL-3.0-or-later). Third-party software retains its own licenses. See [Third-party notices](THIRD_PARTY.md).
