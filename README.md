# SubCast for VLC

Cast a local movie from VLC for Windows with the subtitles burned into the video. The receiver gets the captions as part of the picture, even when it cannot read the original subtitle file. The movie and subtitle files stay unchanged.

**Windows x64 only.** macOS and Linux are currently unsupported. SubCast is an independent project tested with VLC 3.0.24 x64 and a local Cast receiver simulator. Physical TV compatibility can vary.

## Install on Windows

Install SubCast once for your Windows account. After that, open VLC normally. SubCast starts its helper automatically when you need it. You can leave **Start SubCast.cmd** and **Try SubCast.cmd** alone.

### 1. Get VLC and Node.js

- Install [VLC 3 for Windows](https://www.videolan.org/vlc/download-windows.html) (64-bit) if you don't already have it.
- Install [Node.js LTS](https://nodejs.org/en/download) using the **Windows x64 installer (.msi)**. Keep the default options, including npm and the folder `C:\Program Files\nodejs`. SubCast requires Node.js 20 or newer. Keep Node.js installed for playback.

### 2. Download and install SubCast

1. **[Download SubCast as a ZIP](https://github.com/bercium/SubCast/archive/refs/heads/main.zip)**. In File Explorer, right-click the ZIP, choose **Extract All**, and select a folder you can write to, such as Documents.
2. Exit VLC completely. Open the extracted **SubCast-main** folder containing `README.md` and `src`. Running the installer from inside the ZIP can leave it without the files it needs.
3. Double-click **Install SubCast.cmd**. If Windows hides file extensions, it appears as **Install SubCast**. Stay connected to the internet while it downloads the dependencies and creates a short demo.
4. Wait for **SubCast installed and verified.** Press any key to close the installer. Keep the extracted folder for the demo and uninstaller.
5. Reopen VLC and check **View → SubCast - Cast with subtitles**. If you see that entry, the extension is installed. You can check this without turning on your TV.

<details>
<summary>Prefer Git or want to know what the installer downloads?</summary>

Run `git clone https://github.com/bercium/SubCast.git`, open the cloned folder and follow steps 2–5 above.

The installer uses the npm lock file and Windows' built-in `curl.exe` and `tar.exe`. It downloads the Windows package for [imageio-ffmpeg 0.6.0](https://pypi.org/project/imageio-ffmpeg/0.6.0/) and verifies SHA-256 hashes for the package and FFmpeg executable. You don't need to install FFmpeg, Python or a compiler yourself. VLC program files and preferences stay unchanged.

</details>

### 3. Try the optional demo

1. Connect the PC and a Google Cast receiver to the same local network. In VLC, leave **Playback → Renderer** on **Local**.
2. Choose **Media → Open File** and open `sample\SubCast.mp4` from the extracted folder. Pause at the start while you set up the TV.
3. Open **View → SubCast - Cast with subtitles**, choose your TV and check that **Subtitle file** ends in `SubCast.srt`. If the field is empty, click **Browse...** and select it from the same folder.
4. Click **Cast**. Look for a moving test pattern with captions that change every ten seconds. The one-minute demo is silent by design. Click **Stop** in VLC to end the test.

## Cast a movie

1. Open a local movie in VLC.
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
| Installer can't find Node.js | Check that `C:\Program Files\nodejs\node.exe` exists. If it's missing, use the Windows x64 Node.js installer with its default options, then run **Install SubCast.cmd** again. |
| Installer stops before the success message | Check the error in the installer window. Make sure you extracted the whole ZIP to a writable folder and have internet access. For an incomplete download, try a fresh extraction in a new folder. |
| SubCast is missing from View | Paste `%APPDATA%\vlc\lua\extensions` into File Explorer's address bar and look for `subcast.lua`. If missing, rerun the installer under the account you use for VLC. If present, exit all VLC windows and reopen VLC 3. |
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

- **Update from a ZIP** by closing VLC, extracting the latest ZIP into a fresh folder and running **Install SubCast.cmd** again. You can leave the previous version installed during the update.
- **Update from Git** by closing VLC and running `git pull --ff-only` in the project folder. If the dependency lock file changed, run `npm ci --ignore-scripts` before running **Install SubCast.cmd** again.
- **Remove** by closing VLC and running **Uninstall SubCast.cmd**. The installer checks recorded file hashes before replacing or removing files. If you edited a managed file, preserve your changes and restore the installed version first.

The extension lives at `%APPDATA%\vlc\lua\extensions\subcast.lua`. The timing track, helper and dependencies live under `%LOCALAPPDATA%\SubCast`. VLC program files and preferences stay unchanged. Resetting the VLC profile may remove the menu entry.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for portable setup, local receiver tests and the experimental native renderer. No TV is needed to run the automated tests.

## License

SubCast source is licensed under the [GNU General Public License, version 3 or later](LICENSE) (GPL-3.0-or-later). Third-party software retains its own licenses. See [Third-party notices](THIRD_PARTY.md).
