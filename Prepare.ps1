$ErrorActionPreference = 'Stop'
$installed = Join-Path $env:ProgramFiles 'VideoLAN\VLC'
$runtime = Join-Path $PSScriptRoot 'runtime'
$version = (Get-Item -LiteralPath "$installed\vlc.exe").VersionInfo
if (($version.ProductVersion -replace ',', '.') -ne '3.0.24.0') {
    throw 'Expected VLC 3.0.24 in Program Files.'
}
if (Test-Path -LiteralPath $runtime) {
    throw 'runtime already exists. Use a fresh project folder to prepare a new portable copy.'
}
if (!(Test-Path -LiteralPath "$env:ProgramFiles\nodejs\node.exe")) {
    throw 'Expected Node.js in Program Files.'
}
& "$env:ProgramFiles\nodejs\node.exe" "$PSScriptRoot\src\prepare.cjs"
if ($LASTEXITCODE) { throw 'SubCast preparation failed' }
New-Item -ItemType Directory -Path "$runtime\portable" -Force | Out-Null
foreach ($name in 'vlc.exe','libvlc.dll','libvlccore.dll','plugins','locale','lua','skins','COPYING.txt','AUTHORS.txt','vlc.ico') {
    Copy-Item -LiteralPath "$installed\$name" -Destination $runtime -Recurse
}
New-Item -ItemType Directory -Force -Path "$runtime\portable\lua\extensions" | Out-Null
Copy-Item -LiteralPath "$PSScriptRoot\src\subcast.lua" -Destination "$runtime\portable\lua\extensions"
