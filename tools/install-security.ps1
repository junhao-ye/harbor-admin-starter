# Windows x64 only. Install pinned tools locally, without changing PATH.
$ErrorActionPreference = "Stop"
$dest = Join-Path $PSScriptRoot "../.tools"
New-Item -ItemType Directory -Force -Path $dest | Out-Null

function Install-HarborScanner($name, $asset, $sha256) {
    $target = Join-Path $dest "$name.exe"
    $temp = New-TemporaryFile
    try {
        Invoke-WebRequest -Uri "https://github.com/$asset" -OutFile $temp.FullName -TimeoutSec 120
        if ((Get-FileHash -LiteralPath $temp.FullName -Algorithm SHA256).Hash -ne $sha256) {
            throw "SHA-256 mismatch for $name"
        }
        $zip = [IO.Compression.ZipFile]::OpenRead($temp.FullName)
        try {
            $entry = @($zip.Entries | Where-Object Name -eq "$name.exe")
            if ($entry.Count -ne 1) { throw "Unexpected archive for $name" }
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry[0], $target, $true)
        } finally { $zip.Dispose() }
        Write-Output "Installed $name in .tools"
    } finally { Remove-Item -LiteralPath $temp.FullName }
}

Install-HarborScanner "cargo-audit" "rustsec/rustsec/releases/download/cargo-audit%2Fv0.23.0/cargo-audit-x86_64-pc-windows-msvc-v0.23.0.zip" "aafeb61206730029601a72e669a12231f8674427e6248d02f6cb382cb36d56b4"
Install-HarborScanner "gitleaks" "gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_windows_x64.zip" "d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e"
