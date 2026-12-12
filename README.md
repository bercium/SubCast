# SubCast for VLC

Cast local movies from VLC 3 to a Google Cast receiver with subtitles burned into the picture. The movie and subtitle files stay unchanged.

**[Download SubCast](https://github.com/bercium/SubCast/archive/refs/heads/main.zip)** · [Windows](#install-on-windows) · [macOS](#install-on-macos) · [Linux](#install-on-linux) · [First cast](#try-the-demo)

Install once for your account, then open VLC normally. SubCast starts its helper on demand. The installer leaves VLC's application files and preferences alone.

| Platform | Where to open SubCast in VLC 3 | Status |
| --- | --- | --- |
| Windows x64 | **View → SubCast - Cast with subtitles** | Tested with VLC 3.0.24 and a local Cast receiver simulator |
| macOS | **VLC → Extensions → SubCast - Cast with subtitles** | Experimental, tested in headless VLC 3 on macOS |
| Linux desktop | **View → SubCast - Cast with subtitles** | Experimental, tested in headless VLC 3 on Ubuntu 24.04 |

The [automated tests](https://github.com/bercium/SubCast/actions/workflows/test.yml) on macOS and Linux check the installer, video, audio and live subtitle timing with a separate SRT. The graphical menus, device discovery and physical TV playback still need hands-on testing on those platforms. SubCast is independent of VideoLAN and Google.

## Install on Windows

The installed extension runs without **Start SubCast.cmd** or **Try SubCast.cmd**.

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

## Install on macOS

1. Install [VLC 3 for macOS](https://www.videolan.org/vlc/download-macosx.html) and quit it completely with **⌘Q**.
2. Install [Node.js LTS](https://nodejs.org/en/download) (20 or newer, with npm). In Terminal, use [Homebrew](https://brew.sh/) to install the [full FFmpeg build](https://formulae.brew.sh/formula/ffmpeg-full) with subtitle support.

   ```sh
   brew install ffmpeg-full
   ```

3. [Download the ZIP](https://github.com/bercium/SubCast/archive/refs/heads/main.zip) and double-click it to extract it in Downloads. In Terminal, run the following commands as your normal user. Adjust the first line if you saved the folder elsewhere.

   ```sh
   cd ~/Downloads/SubCast-main
   npm run install:vlc
   ```

4. Wait for **SubCast installed and verified.** Reopen VLC and look under **VLC → Extensions**. Allow local network access if macOS asks when you scan for TVs.

## Install on Linux

1. Use a native desktop package of VLC 3 with Lua, Chromecast output and the Qt interface. Snap and Flatpak builds may isolate the extension from the helper and are untested. Close VLC.
2. Install [Node.js](https://nodejs.org/en/download) 20 or newer with npm, plus FFmpeg with libass, libx264 and AAC. **Browse...** uses Zenity or KDialog. You can also paste a full subtitle path. On Debian or Ubuntu, install the media tools with the following command.

   ```sh
   sudo apt install vlc ffmpeg zenity
   ```

3. [Download the ZIP](https://github.com/bercium/SubCast/archive/refs/heads/main.zip) and extract it in Downloads. Open a terminal and run the installer as the user who runs VLC, without `sudo`.

   ```sh
   cd ~/Downloads/SubCast-main
   npm run install:vlc
   ```

4. Wait for **SubCast installed and verified.** Reopen VLC and check **View → SubCast - Cast with subtitles**.

On macOS and Linux, keep Node.js and FFmpeg installed. SubCast records their paths so you can open VLC from the desktop. If you move either tool, run the installer again. To choose a particular FFmpeg build, run `SUBCAST_FFMPEG=/absolute/path/to/ffmpeg npm run install:vlc`.

## Try the demo

1. Connect your computer and a Google Cast receiver to the same local network. Leave **Playback → Renderer** on **Local** (**No renderer** on macOS).
2. Open the generated `sample/SubCast.mp4` in VLC. Pause at the start while you set up the TV.
3. Open **SubCast - Cast with subtitles** from **View** or **VLC → Extensions** on macOS. Choose your TV and check that **Subtitle file** ends in `SubCast.srt`. If the field is empty, click **Browse...** and select it from the same folder.
4. Click **Cast**. Look for a moving test pattern with captions that change every ten seconds. The one-minute demo is silent by design. Click **Stop** in VLC to end the test.

## Cast a movie

1. Open a local movie in VLC.
2. Leave **Playback → Renderer** on **Local** or **No renderer**. Select the audio track you want. You can pause at a starting point.
3. Open **SubCast - Cast with subtitles** from **View** or **VLC → Extensions** on macOS and choose the TV.
4. Check the subtitle selection below, then click **Cast**. Use VLC’s Stop button to finish.

| Subtitle source | What to select |
| --- | --- |
| Separate SRT | Check **Subtitle file** or click **Browse...**. You can paste a full path. A file entered here takes priority. |
| Embedded track | Choose **Subtitle → Sub Track** before opening SubCast. Clear the file field. |

SubCast looks for `Movie.srt` next to `Movie.mp4`. On Windows and Linux it can also suggest a matching SRT from the last file dialog saved by VLC on exit. Check the suggestion before casting. **Subtitle → Add Subtitle File** alone may leave the SubCast field blank because VLC 3 does not expose that path to the extension.

## Adjust subtitles while watching

With a separate SRT and a movie of known length, focus VLC and use its [default subtitle delay shortcuts](https://github.com/videolan/vlc/blob/3.0.x/src/libvlc-module.c).

| If the captions are… | Windows / Linux | macOS | Effect per press |
| --- | --- | --- | --- |
| Late | **G** | **H** | Show 50 ms earlier |
| Early | **H** | **J** | Show 50 ms later |

For an exact offset, open **Track Synchronization** under **Tools** (**Playback** on macOS) and set subtitle synchronization in seconds. Leave the SubCast timing track selected. It enables VLC's native shortcuts and contains no visible captions.

SubCast checks the delay at video section boundaries and uses it for upcoming sections. **Keep playing.** Video already encoded or buffered on the TV keeps its previous timing. Allow several seconds for changes to appear. Low-bitrate videos and large receiver buffers can take longer. Large negative adjustments can briefly affect playback as VLC adjusts its audio and video clock.

**SubCast - Cast with subtitles → Timing and jump** also lets you enter a delay in milliseconds. Use **Apply** to update future sections, or **Reset** then **Apply** to restore zero delay. Close the dialog when done. Choosing **Deactivate** turns off automatic timing updates.

## Seek

Drag VLC's seek bar or use **Timing and jump** to enter a time such as `0:42:30` and click **Jump**. Jump also applies the displayed delay. Playback starts near a 3.2-second section boundary and may need to buffer. VLC’s clock and slider can show an incorrect position after a jump. To change tracks, stop and reopen the original file locally.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Installer can't find Node.js | On Windows check that `C:\Program Files\nodejs\node.exe` exists. On macOS or Linux run `node -v` and `npm -v` in the same terminal you use to install SubCast. |
| Installer stops before the success message | Check the error in the installer window. Make sure you extracted the whole ZIP to a writable folder and have internet access. For an incomplete download, try a fresh extraction in a new folder. |
| SubCast is missing | Check for `subcast.lua` in the extension folder listed below. On Windows paste `%APPDATA%\vlc\lua\extensions` into File Explorer. If missing, rerun setup as the user who runs VLC. If present, quit VLC completely and reopen VLC 3. |
| Helper unavailable on macOS or Linux | Reinstall after changing Node.js or FFmpeg paths. Use a native VLC build with access to your home directory and permission to start subprocesses. |
| Browse doesn't open a dialog | Paste the absolute subtitle path into **Subtitle file**. On Linux, install Zenity or KDialog to enable the picker. |
| No TV appears | Put both devices on the same local network. Try **Scan again** or enter the receiver's IPv4 address. Manual entry uses TCP port 8009. |
| Blank TV or no sound | Check that playback starts locally, then check the selected SRT and audio track. The TV needs access to VLC on TCP port 18010 on the computer. Try the silent demo to isolate a movie-specific video problem. |
| Captions look wrong | Prefer UTF-8 SRT. Confirm the file matches the movie's edition. ASS, SSA and VTT are accepted but less tested. |
| Delay changes seem slow | Wait for buffered video to play. Check the native timing track is active. If needed, use **Timing and jump → Apply**. |
| Seeking is unavailable | The video needs a known duration. For continuous streams, set the start time and delay before casting. |
| Playback stalls | Encoding runs on the PC and can be demanding at high resolutions. After a long pause, reopen the movie and cast again. |

## How it works

The Lua extension adds a menu entry in VLC. For a separate file the Node.js helper runs FFmpeg on demand and serves H.264 video with stereo AAC when audio is present. VLC reads the session-specific URL on `127.0.0.1` and sends the stream to the TV through VLC's Chromecast output. Videos of known duration use an HLS playlist so the computer can render just the sections requested. Embedded subtitles use VLC's own transcoder. Their timing behavior differs from external SRT files.

External video formats include MP4, MOV, AVI, M4V, MKV, WebM, TS, M2TS, MPG, MPEG and WMV on local drives. Burned captions cannot be switched off on the TV.

Use a trusted local network. SubCast discovers receivers over mDNS. The TV connects to VLC over the LAN. No external conversion service is involved. The helper starts on demand and exits after 20 minutes without section requests. Diagnostic logs can include media paths, private network addresses and temporary playback URLs. Redact them before sharing.

## Update or remove

Close VLC first. For an update, extract the latest ZIP into a fresh folder, or run `git pull --ff-only` followed by `npm ci --ignore-scripts` in your clone. Run the command for your platform from the project folder.

| Platform | Install or update | Uninstall |
| --- | --- | --- |
| Windows | **Install SubCast.cmd** | **Uninstall SubCast.cmd** |
| macOS / Linux | `npm run install:vlc` | `npm run uninstall:vlc` |

The installer checks hashes before replacing or removing files. If you edited a managed file, preserve your changes and restore the installed version first. The uninstaller leaves VLC, Node.js and system FFmpeg in place.

| Platform | VLC extension folder | SubCast helper |
| --- | --- | --- |
| Windows | `%APPDATA%\vlc\lua\extensions` | `%LOCALAPPDATA%\SubCast` |
| [macOS](https://github.com/videolan/vlc/blob/3.0.x/src/darwin/dirs.c) | `~/Library/Application Support/org.videolan.vlc/lua/extensions` | `~/Library/Application Support/org.videolan.vlc/subcast` |
| [Linux](https://github.com/videolan/vlc/blob/3.0.x/src/posix/dirs.c) | `~/.local/share/vlc/lua/extensions` | `~/.local/share/vlc/subcast` |

On Linux, `XDG_DATA_HOME` overrides `~/.local/share`. Use the same setting during installation and playback.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for portable setup, local receiver tests and the experimental native renderer. No TV is needed to run the automated tests.

## License

SubCast source is licensed under the [GNU General Public License, version 3 or later](LICENSE) (GPL-3.0-or-later). Third-party software retains its own licenses. See [Third-party notices](THIRD_PARTY.md).
