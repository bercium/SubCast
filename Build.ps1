$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    New-Item -ItemType Directory -Force build,plugin | Out-Null
    function Get-VerifiedArchive($Url, $Name, $Hash, $Target, $Member) {
        if (Test-Path -LiteralPath $Target) { return }
        if (!(Test-Path -LiteralPath $Name)) {
            curl.exe --fail --location --retry 2 -o $Name $Url
            if ($LASTEXITCODE) { throw "Download failed for $Name" }
        }
        if ((Get-FileHash -LiteralPath $Name).Hash -ne $Hash) { throw "Invalid checksum on $Name" }
        $extra = @()
        if ($Member) { $extra += $Member }
        tar.exe -xf $Name -C build @extra
        if ($LASTEXITCODE) { throw "Extraction failed for $Name" }
    }
    $zig = '.\build\zig-windows-x86_64-0.13.0\zig.exe'
    Get-VerifiedArchive 'https://ziglang.org/download/0.13.0/zig-windows-x86_64-0.13.0.zip' 'build\zig.zip' 'd859994725ef9402381e557c60bb57497215682e355204d754ee3df75ee3c158' $zig
    Get-VerifiedArchive 'https://download.videolan.org/pub/videolan/vlc/3.0.24/vlc-3.0.24.tar.xz' 'build\vlc.tar.xz' 'e7cab503d1d7d5849b89d2cf0e1ee60d0ef6d012407791b644b9cfc0cc225fdf' 'build\vlc-3.0.24\include' 'vlc-3.0.24/include'
    $env:ZIG_GLOBAL_CACHE_DIR = "$PSScriptRoot\build\zig-cache"
    & $zig dlltool -m i386:x86-64 -d src/libvlccore.def -l build/libvlccore.lib
    if ($LASTEXITCODE) { throw 'Import library failed' }
    & $zig cc -target x86_64-windows-gnu -O2 -s -shared -Wall -Wextra -isystem build/vlc-3.0.24/include src/subcast.c build/libvlccore.lib -lws2_32 -o plugin/libsubcast_plugin.dll
    if ($LASTEXITCODE) { throw 'Plugin build failed' }
    Get-FileHash plugin/libsubcast_plugin.dll
} finally {
    Pop-Location
}
