# Guangying - manual APK build (no Gradle, no Maven)
# ASCII only on purpose: Windows PowerShell 5.1 reads .ps1 as ANSI unless BOM,
# so any non-ASCII here risks mojibake in paths/messages.
$ErrorActionPreference = 'Stop'

$root = $PSScriptRoot
$out  = Join-Path $root 'build'
$SDK  = 'C:\Users\26702\Android\Sdk'
$JDK  = 'D:\Environment\JDK\jdk-17.0.19'
$BT   = Join-Path $SDK 'build-tools\34.0.0'
$AJ   = Join-Path $SDK 'platforms\android-34\android.jar'

$AAPT2   = Join-Path $BT 'aapt2.exe'
$D8      = Join-Path $BT 'd8.bat'
$ZIPALIGN= Join-Path $BT 'zipalign.exe'
$APKSIGN = Join-Path $BT 'apksigner.bat'
$JAVAC   = Join-Path $JDK 'bin\javac.exe'
$KEYTOOL = Join-Path $JDK 'bin\keytool.exe'

$VERSION_CODE = 20
$VERSION_NAME = '0.12.0'

foreach ($p in @($AAPT2,$D8,$ZIPALIGN,$APKSIGN,$JAVAC,$KEYTOOL,$AJ)) {
    if (-not (Test-Path $p)) { throw "missing build component: $p" }
}

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Path $out            | Out-Null
New-Item -ItemType Directory -Path "$out\classes"  | Out-Null
New-Item -ItemType Directory -Path "$out\dex"      | Out-Null

function Step([string]$name) { Write-Host "==> $name" -ForegroundColor Cyan }

# ---------- 1. compile resources ----------
Step 'aapt2 compile (res)'
& $AAPT2 compile --dir (Join-Path $root 'res') -o "$out\res.zip"
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile failed' }

# ---------- 2. link resources + pack assets ----------
Step 'aapt2 link (manifest + assets)'
& $AAPT2 link `
    -o "$out\base.apk" `
    -I $AJ `
    --manifest (Join-Path $root 'AndroidManifest.xml') `
    -A (Join-Path $root 'assets') `
    --min-sdk-version 24 `
    --target-sdk-version 34 `
    --version-code $VERSION_CODE `
    --version-name $VERSION_NAME `
    --auto-add-overlay `
    "$out\res.zip"
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link failed' }

# ---------- 2.5 note ----------
# aapt2 on Windows writes asset sub-dirs with backslashes and deflates
# resources.arsc; both are fatal on modern Android. tools/pack.py fixes the
# entries while it injects classes.dex (step 5) - see that file for details.

# ---------- 3. compile java ----------
Step 'javac'
$srcs = @(Get-ChildItem (Join-Path $root 'src') -Recurse -Filter *.java | ForEach-Object { $_.FullName })
if ($srcs.Count -eq 0) { throw 'no java sources found' }
& $JAVAC -encoding UTF-8 -source 8 -target 8 -nowarn -Xlint:-options `
    -bootclasspath $AJ -d "$out\classes" @srcs
if ($LASTEXITCODE -ne 0) { throw 'javac failed' }

# ---------- 4. dex ----------
Step 'd8'
$classes = @(Get-ChildItem "$out\classes" -Recurse -Filter *.class | ForEach-Object { $_.FullName })
& $D8 --min-api 24 --lib $AJ --output "$out\dex" @classes
if ($LASTEXITCODE -ne 0) { throw 'd8 failed' }

# ---------- 5. repackage: fix asset paths, resources.arsc STORED, add dex ----------
Step 'pack classes.dex'
$PY = 'C:\Users\26702\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'
if (-not (Test-Path $PY)) { $PY = 'python' }
& $PY -X utf8 (Join-Path $root 'tools\pack.py') "$out\base.apk" "$out\dex\classes.dex" "$out\unsigned.apk"
if ($LASTEXITCODE -ne 0) { throw 'pack.py failed' }

# ---------- 6. zipalign ----------
Step 'zipalign'
& $ZIPALIGN -f -p 4 "$out\unsigned.apk" "$out\aligned.apk"
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed' }

# ---------- 7. sign ----------
$ks = Join-Path $root 'debug.keystore'
if (-not (Test-Path $ks)) {
    Step 'generate keystore'
    & $KEYTOOL -genkeypair -keystore $ks -storepass android -keypass android `
        -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 `
        -dname 'CN=Android Debug,O=Android,C=US' 2>&1 | Out-Null
}

Step 'apksigner'
$final = Join-Path $root 'filmapp.apk'
& $APKSIGN sign --ks $ks --ks-pass pass:android --key-pass pass:android `
    --min-sdk-version 21 --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true `
    --out $final "$out\aligned.apk"
if ($LASTEXITCODE -ne 0) { throw 'apksigner failed' }

# ---------- 8. verify ----------
Step 'verify'
& $APKSIGN verify --min-sdk-version 24 $final
if ($LASTEXITCODE -ne 0) { throw 'apksigner verify failed' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [System.IO.Compression.ZipFile]::OpenRead($final)
try {
    $arsc = $z.Entries | Where-Object { $_.FullName -eq 'resources.arsc' }
    if (-not $arsc) { throw 'resources.arsc missing' }
    if ($arsc.CompressedLength -ne $arsc.Length) {
        throw "resources.arsc is compressed ($($arsc.CompressedLength) != $($arsc.Length)) - installer would reject it"
    }
    $bad = @($z.Entries | Where-Object { $_.FullName -like '*\*' })
    if ($bad.Count -gt 0) { throw ('backslash entries remain: ' + ($bad.FullName -join ', ')) }
    Write-Host ("    entries=" + $z.Entries.Count + "  resources.arsc stored OK") -ForegroundColor DarkGray
} finally { $z.Dispose() }

$size = [math]::Round((Get-Item $final).Length / 1KB, 1)
Write-Host ""
Write-Host "OK -> $final  ($size KB)" -ForegroundColor Green

