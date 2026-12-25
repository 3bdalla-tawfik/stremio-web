# Uploads dist\Stremio-Party-Windows.zip to Firebase Storage. Open apps then offer it as an update.
# The version travels as metadata of the ZIP, so both always change together.
# Needs the Google Cloud CLI, signed in with "gcloud auth login" as an owner of the Firebase project.
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$name = 'Stremio-Party-Windows.zip'
$archive = Join-Path $root "dist\$name"
$versionEntry = 'Stremio Party/app/version.txt'
$configFile = Join-Path $root '.stremio-party.firebase.local.json'

if (!(Test-Path -LiteralPath $archive -PathType Leaf)) { throw 'Build the ZIP with desktop\package.ps1 first.' }
if (!(Test-Path -LiteralPath $configFile -PathType Leaf)) { throw 'The local Firebase Web config is required to find the project.' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    $entry = $zip.Entries | Where-Object { $_.FullName.Replace('\', '/') -eq $versionEntry }
    if (!$entry) { throw 'This ZIP has no version. Build the app and the ZIP again.' }
    $reader = New-Object IO.StreamReader($entry.Open())
    try { $version = [int]$reader.ReadToEnd().Trim() } finally { $reader.Dispose() }
}
finally { $zip.Dispose() }

$project = (Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json).projectId
$bucket = "$project.firebasestorage.app"
$address = "https://firebasestorage.googleapis.com/v0/b/$bucket/o/releases%2F$name"
$live = 0
try {
    $live = [int](Invoke-RestMethod -Uri $address).metadata.version
}
catch {
    # 404 means that nothing was published yet.
    if (!$_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 404) { throw }
}
if ($version -le $live) { throw "Version $live is already published. Raise the number in desktop\version.txt, then build the app and the ZIP again." }

gcloud storage cp $archive "gs://$bucket/releases/$name" --project $project --custom-metadata "version=$version" --cache-control 'no-cache'
if ($LASTEXITCODE -ne 0) { throw 'The upload failed.' }
"Published version $version."
