param([switch]$NoBrowser, [ValidatePattern('^[a-p]{32}$')][string[]]$StoreExtensionId = @())
$ErrorActionPreference = 'Stop'
$install = Join-Path $env:LOCALAPPDATA 'SiteWidget'
$extensionDir = Join-Path $install 'extension'
New-Item -Type Directory -Force $extensionDir | Out-Null
$binary = Join-Path $PSScriptRoot 'site-widget.exe'
if (!(Test-Path -LiteralPath $binary)) { $binary = Join-Path $PSScriptRoot 'target/release/site-widget.exe' }
Copy-Item -LiteralPath $binary -Destination $install -Force
Copy-Item -Path (Join-Path $PSScriptRoot 'extension/*') -Destination $extensionDir -Force
$extension = Get-Content -Raw (Join-Path $extensionDir 'manifest.json') | ConvertFrom-Json
$sha = [System.Security.Cryptography.SHA256]::Create()
try { $digest = $sha.ComputeHash([Convert]::FromBase64String($extension.key)) } finally { $sha.Dispose() }
$id = -join ($digest[0..15] | ForEach-Object { [char](97 + ($_ -shr 4)); [char](97 + ($_ -band 15)) })
$name = 'me.suleimanalnsour.site_widget'
$manifestPath = Join-Path $install 'native-host.json'
$origins = @($id) + $StoreExtensionId | Select-Object -Unique | ForEach-Object { "chrome-extension://$_/" }
$data = @{
 name = $name
 description = 'Pins Site Widget browser windows on Windows'
 path = Join-Path $install 'site-widget.exe'
 type = 'stdio'
 allowed_origins = @($origins)
} | ConvertTo-Json
[IO.File]::WriteAllText($manifestPath, $data, [Text.UTF8Encoding]::new($false))
foreach ($browser in @('Microsoft\Edge', 'Google\Chrome')) {
 $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey("Software\$browser\NativeMessagingHosts\$name")
 try { $key.SetValue('', $manifestPath) } finally { $key.Dispose() }
}
Write-Output "Companion installed for Edge and Chrome. Extension ID: $id"
Write-Output "Load unpacked extension from $extensionDir"
if (!$NoBrowser) {
 $edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft/Edge/Application/msedge.exe'
 if (Test-Path -LiteralPath $edge) { Start-Process $edge -ArgumentList 'edge://extensions/' -WindowStyle Hidden }
 Start-Process explorer.exe -ArgumentList ('"' + $extensionDir + '"')
}
