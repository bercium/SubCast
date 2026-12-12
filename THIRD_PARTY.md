# Third-party software

This repository contains the SubCast source, tests and a sample subtitle file. The installer fetches dependencies locally. Third-party binaries and npm packages are excluded from the source distribution.

| Component | Source and use |
| --- | --- |
| VLC media player | [VideoLAN](https://www.videolan.org/vlc/). The regular extension runs inside a user-installed copy. Optional development setup copies that runtime into the ignored `runtime` folder. |
| Node.js and npm | [Node.js](https://nodejs.org/). Installed separately. |
| FFmpeg 7.1 | [FFmpeg](https://ffmpeg.org/) Windows essentials build by [Gyan](https://www.gyan.dev/ffmpeg/builds/), retrieved from the [imageio-ffmpeg 0.6.0 Windows wheel](https://pypi.org/project/imageio-ffmpeg/0.6.0/#files). See `tools\ffmpeg.exe -L` for the build's license. |
| FFmpeg on macOS and Linux | Installed separately. SubCast checks the available [FFmpeg](https://ffmpeg.org/) build for subtitle rendering and encoding support. Use `ffmpeg -L` for the license of your build. |
| Subtitle file picker | Uses Windows PowerShell, macOS AppleScript or an optional Linux installation of Zenity or KDialog. |
| Discovery libraries | [multicast-dns](https://www.npmjs.com/package/multicast-dns), [dns-packet](https://www.npmjs.com/package/dns-packet), [@leichtgewicht/ip-codec](https://www.npmjs.com/package/@leichtgewicht/ip-codec) and [thunky](https://www.npmjs.com/package/thunky). MIT license files are copied beside the installed libraries. See [package-lock.json](package-lock.json) for exact versions and integrity hashes. |
| Integration tests | [Python](https://www.python.org/) and [cryptography](https://pypi.org/project/cryptography/) provide the local test environment. |
| Optional native build | [Zig](https://ziglang.org/) and [VLC headers](https://download.videolan.org/pub/videolan/vlc/3.0.24/). The build script pins both download hashes. |

The supported release format is a source checkout. If packaging third-party binaries separately, review their licenses and source distribution requirements first.
