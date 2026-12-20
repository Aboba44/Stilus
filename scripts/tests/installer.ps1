# Только на одноразовой Windows-машине GitHub Actions.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'Требуется изолированный раннер GitHub.'
}
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$setup = (Resolve-Path "dist/Stilus-Setup-$version.exe").Path
$folder = Join-Path $env:RUNNER_TEMP 'Stilus Test'
$exe = Join-Path $folder 'Stilus.exe'
$profileDir = Join-Path $env:APPDATA 'Stilus'
$map = Join-Path $profileDir 'Sample map.wmap'
$settings = Join-Path $profileDir 'settings.json'
$desktop = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Stilus.lnk'
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Stilus.lnk'
$classes = 'HKCU:\Software\Classes'
$command = "$classes\Stilus.Map\shell\open\command"
if ((Test-Path $folder) -or (Test-Path $profileDir) -or (Test-Path "$classes\.wmap")) {
    throw 'Профиль не чистый'
}
function Invoke-StilusSetup($file, $arguments) {
    $process = Start-Process -FilePath $file -ArgumentList $arguments -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "$file exit $($process.ExitCode)" }
}
function Test-StilusInstall {
    if ((Get-Item $exe).VersionInfo.FileVersion -ne $version) { throw 'Версия приложения' }
    $shell = New-Object -ComObject WScript.Shell
    foreach ($link in $desktop,$menu) {
        if ($shell.CreateShortcut($link).TargetPath -ne $exe) { throw "Ярлык $link" }
    }
    if ((Get-Item "$classes\.wmap").GetValue('') -ne 'Stilus.Map' -or
        (Get-Item $command).GetValue('') -ne ('"' + $exe + '" "%1"')) { throw 'Открытие .wmap' }
}
function Test-StilusData {
    if ((Get-Content -Raw $map).Trim() -ne 'test-map' -or
        (Get-Content -Raw $settings).Trim() -ne '{"lang":"ru"}') { throw 'Изменены данные пользователя' }
}
Invoke-StilusSetup $setup "/S /currentuser /D=$folder"
Test-StilusInstall
New-Item -ItemType Directory -Path $profileDir -Force | Out-Null
Set-Content $settings '{"lang":"ru"}'
Set-Content $map 'test-map'
Invoke-StilusSetup $setup '/S /currentuser'
Test-StilusInstall
Test-StilusData
Invoke-StilusSetup (Join-Path $folder 'Uninstall Stilus.exe') '/S /currentuser'
foreach ($item in $exe,$desktop,$menu,$command) {
    if (Test-Path $item) { throw "Осталось после удаления: $item" }
}
Test-StilusData
