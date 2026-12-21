@echo off
setlocal
chcp 65001 >nul
title MCID Bot - Register server commands
pushd "%~dp0" || exit /b 1
if not exist "scripts\register-commands.mjs" (
  echo ZIPをすべて展開し、展開したフォルダーから実行してください。
  goto failed
)
node.exe -e "process.exit(Number(process.versions.node.split('.')[0]) >= 18 ? 0 : 1)" >nul 2>&1
if errorlevel 1 (
  echo Node.js の新しいLTS版をインストールしてから再度開いてください。
  goto failed
)
echo MCID Bot の6つのコマンドを指定サーバーだけに登録します。
echo 1. Application ID は Discord Developer Portal の General Information にあります。
echo 2. Server ID は Discord でサーバーアイコンを右クリックしてコピーします。
echo 3. Bot Token は入力を隠し、この処理の間だけ使用します。
echo.
powershell.exe -NoLogo -NoProfile -Command "$ErrorActionPreference = 'Stop'; $app = (Read-Host '1. Application ID').Trim(); if ($app -notmatch '^[0-9]{15,20}$') { Write-Host 'Invalid Application ID'; exit 1 }; $guild = (Read-Host '2. Server ID').Trim(); if ($guild -notmatch '^[0-9]{15,20}$') { Write-Host 'Invalid Server ID'; exit 1 }; $env:DISCORD_APPLICATION_ID = $app; $env:DISCORD_GUILD_ID = $guild; $secret = Read-Host '3. Bot Token' -AsSecureString; if ($secret.Length -eq 0) { Write-Host 'Missing token'; exit 1 }; try { $env:DISCORD_BOT_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password; node.exe ./scripts/register-commands.mjs; $result = $LASTEXITCODE } finally { $env:DISCORD_BOT_TOKEN = $null; $secret.Dispose() }; exit $result"
if errorlevel 1 goto failed
echo.
echo 6件の登録が完了しました。Discordの対象サーバーで /mcid を試してください。
popd
pause
exit /b 0

:failed
echo.
echo 登録を完了できませんでした。上のメッセージを確認してください。
echo エラーを共有するときはトークンを含めないでください。
popd
pause
exit /b 1
