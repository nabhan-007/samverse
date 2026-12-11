# Adds this machine's current public IP to the Samverse Atlas project, so dev can
# reach the cluster from any network. Run after joining a new network.
# The API key lives in user environment variables, never in this repo.
$ErrorActionPreference = "Stop"

$pub = [Environment]::GetEnvironmentVariable("MONGODB_ATLAS_PUBLIC_API_KEY", "User")
$priv = [Environment]::GetEnvironmentVariable("MONGODB_ATLAS_PRIVATE_API_KEY", "User")
$project = [Environment]::GetEnvironmentVariable("MONGODB_ATLAS_PROJECT_ID", "User")
if (-not $pub -or -not $priv -or -not $project) {
  throw "Set MONGODB_ATLAS_PUBLIC_API_KEY, MONGODB_ATLAS_PRIVATE_API_KEY and MONGODB_ATLAS_PROJECT_ID as user environment variables first."
}

$ip = (& curl.exe -s --max-time 10 https://api.ipify.org).Trim()
if ($ip -notmatch '^\d{1,3}(\.\d{1,3}){3}$') {
  throw "Could not read the public IP (got '$ip')."
}

$body = "[{`"ipAddress`":`"$ip`",`"comment`":`"dev $(Get-Date -Format yyyy-MM-dd)`"}]"
$tmp = [System.IO.Path]::GetTempFileName()
Set-Content -Path $tmp -Value $body -NoNewline -Encoding ascii
$out = & curl.exe -s -w "`n%{http_code}" --digest -u "${pub}:${priv}" `
  -H "Accept: application/vnd.atlas.2023-01-01+json" `
  -H "Content-Type: application/json" `
  -X POST "https://cloud.mongodb.com/api/atlas/v2/groups/$project/accessList" `
  --data "@$tmp"
Remove-Item $tmp -ErrorAction SilentlyContinue

$status = $out[-1]
$raw = ($out | Select-Object -SkipLast 1) -join "`n"

if ($status -eq "201" -or $status -eq "200") {
  "Added $ip to the Atlas access list."
} elseif ($status -eq "409") {
  "$ip is already on the Atlas access list."
} else {
  "Atlas returned $status. $raw"
  exit 1
}
