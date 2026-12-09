param(
    [string]$InputOsm = "",
    [string]$OutputOsm = "D:\Severny_Puls\tools\maperitive-en\murmansk-en.osm",
    [double]$MinLon = 32.90,
    [double]$MinLat = 68.88,
    [double]$MaxLon = 33.25,
    [double]$MaxLat = 69.05,
    [int]$LonParts = 4,
    [int]$LatParts = 3,
    [int]$MaxSubdivideDepth = 3
)

$ErrorActionPreference = "Stop"
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12

$workDir = Split-Path -Parent $OutputOsm
if (-not (Test-Path $workDir)) {
    New-Item -ItemType Directory -Force -Path $workDir | Out-Null
}

$rawOsm = Join-Path $workDir "murmansk-raw.osm"

function Test-ValidOsmXml([string]$xmlText) {
    if ([string]::IsNullOrWhiteSpace($xmlText)) { return $false }
    if ($xmlText -match '<html' -or $xmlText -match 'runtime error' -or $xmlText -match 'too many nodes') {
        return $false
    }
    return ($xmlText -match '<osm')
}

function Get-OsmErrorDetail([System.Management.Automation.ErrorRecord]$errRecord) {
    try {
        $resp = $errRecord.Exception.Response
        if ($resp -and ($resp -is [System.Net.HttpWebResponse])) {
            $stream = $resp.GetResponseStream()
            if ($stream) {
                $reader = New-Object System.IO.StreamReader($stream)
                $body = $reader.ReadToEnd()
                $reader.Dispose()
                if (-not [string]::IsNullOrWhiteSpace($body)) {
                    return $body.Trim()
                }
            }
        }
    } catch {}
    return $errRecord.Exception.Message
}

function Save-CleanOsmDocument([System.Xml.XmlDocument]$doc, [string]$targetPath) {
    $settings = New-Object System.Xml.XmlWriterSettings
    $settings.Indent = $true
    $settings.Encoding = New-Object System.Text.UTF8Encoding($false)

    $writer = [System.Xml.XmlWriter]::Create($targetPath, $settings)
    try {
        $doc.Save($writer)
    } finally {
        $writer.Dispose()
    }
}

function Add-BboxToMergedDoc(
    [double]$bMinLon,
    [double]$bMinLat,
    [double]$bMaxLon,
    [double]$bMaxLat,
    [int]$depth,
    [System.Xml.XmlDocument]$mergedDoc,
    [System.Xml.XmlElement]$osmRoot,
    [hashtable]$seenNodes,
    [hashtable]$seenWays,
    [hashtable]$seenRelations
) {
    $inv = [System.Globalization.CultureInfo]::InvariantCulture
    $bboxStr = [string]::Format($inv, "{0:0.######},{1:0.######},{2:0.######},{3:0.######}", $bMinLon, $bMinLat, $bMaxLon, $bMaxLat)
    $url = "https://api.openstreetmap.org/api/0.6/map?bbox=$bboxStr"

    $attempt = 0
    $maxAttempts = 2
    $partText = $null
    $lastError = ""

    while ($null -eq $partText -and $attempt -lt $maxAttempts) {
        $attempt++
        try {
            $resp = Invoke-WebRequest -Uri $url -Headers @{ "User-Agent" = "SevernyPulsMurmanskMap/1.0" } -TimeoutSec 120
            $candidate = [string]$resp.Content
            if (-not (Test-ValidOsmXml $candidate)) {
                throw "Invalid OSM XML in response."
            }
            $partText = $candidate
        } catch {
            $lastError = Get-OsmErrorDetail $_
            if ($attempt -lt $maxAttempts) {
                Start-Sleep -Seconds ($attempt * 2)
            }
        }
    }

    if ($null -eq $partText) {
        if ($depth -lt $MaxSubdivideDepth) {
            $midLon = ($bMinLon + $bMaxLon) / 2.0
            $midLat = ($bMinLat + $bMaxLat) / 2.0
            Write-Host "Subdividing bbox [$bboxStr] (depth $($depth + 1)): $lastError"

            Add-BboxToMergedDoc $bMinLon $bMinLat $midLon $midLat ($depth + 1) $mergedDoc $osmRoot $seenNodes $seenWays $seenRelations
            Add-BboxToMergedDoc $midLon $bMinLat $bMaxLon $midLat ($depth + 1) $mergedDoc $osmRoot $seenNodes $seenWays $seenRelations
            Add-BboxToMergedDoc $bMinLon $midLat $midLon $bMaxLat ($depth + 1) $mergedDoc $osmRoot $seenNodes $seenWays $seenRelations
            Add-BboxToMergedDoc $midLon $midLat $bMaxLon $bMaxLat ($depth + 1) $mergedDoc $osmRoot $seenNodes $seenWays $seenRelations
            return
        }
        throw "Failed to fetch bbox [$bboxStr]: $lastError"
    }

    $cleanPart = [regex]::Replace($partText, '<!DOCTYPE[^>]*>\s*', '', 'Singleline')
    $partDoc = New-Object System.Xml.XmlDocument
    $partDoc.LoadXml($cleanPart)

    foreach ($n in @($partDoc.osm.node)) {
        if ($n -and $n.id -and -not $seenNodes.ContainsKey([string]$n.id)) {
            $seenNodes[[string]$n.id] = $true
            $imported = $mergedDoc.ImportNode($n, $true)
            [void]$osmRoot.AppendChild($imported)
        }
    }

    foreach ($w in @($partDoc.osm.way)) {
        if ($w -and $w.id -and -not $seenWays.ContainsKey([string]$w.id)) {
            $seenWays[[string]$w.id] = $true
            $imported = $mergedDoc.ImportNode($w, $true)
            [void]$osmRoot.AppendChild($imported)
        }
    }

    foreach ($r in @($partDoc.osm.relation)) {
        if ($r -and $r.id -and -not $seenRelations.ContainsKey([string]$r.id)) {
            $seenRelations[[string]$r.id] = $true
            $imported = $mergedDoc.ImportNode($r, $true)
            [void]$osmRoot.AppendChild($imported)
        }
    }

    Start-Sleep -Milliseconds 350
}

function Merge-BoundingBoxesToRawOsm(
    [double]$lon0,
    [double]$lat0,
    [double]$lon1,
    [double]$lat1,
    [int]$xSteps,
    [int]$ySteps,
    [string]$mergedPath
) {
    $mergedDoc = New-Object System.Xml.XmlDocument
    $osmRoot = $mergedDoc.CreateElement("osm")
    $osmRoot.SetAttribute("version", "0.6")
    $osmRoot.SetAttribute("generator", "SevernyPulsMerger")
    [void]$mergedDoc.AppendChild($osmRoot)

    $seenNodes = @{}
    $seenWays = @{}
    $seenRelations = @{}

    $lonStep = ($lon1 - $lon0) / $xSteps
    $latStep = ($lat1 - $lat0) / $ySteps

    for ($ix = 0; $ix -lt $xSteps; $ix++) {
        for ($iy = 0; $iy -lt $ySteps; $iy++) {
            $bMinLon = $lon0 + ($ix * $lonStep)
            $bMaxLon = if ($ix -eq ($xSteps - 1)) { $lon1 } else { $lon0 + (($ix + 1) * $lonStep) }
            $bMinLat = $lat0 + ($iy * $latStep)
            $bMaxLat = if ($iy -eq ($ySteps - 1)) { $lat1 } else { $lat0 + (($iy + 1) * $latStep) }

            Add-BboxToMergedDoc $bMinLon $bMinLat $bMaxLon $bMaxLat 0 $mergedDoc $osmRoot $seenNodes $seenWays $seenRelations
        }
    }

    Save-CleanOsmDocument -doc $mergedDoc -targetPath $mergedPath
    Write-Host "Merged OSM saved: $mergedPath (nodes: $($seenNodes.Count), ways: $($seenWays.Count), relations: $($seenRelations.Count))"
}

if (-not $InputOsm -or -not (Test-Path $InputOsm)) {
    Merge-BoundingBoxesToRawOsm `
        -lon0 $MinLon `
        -lat0 $MinLat `
        -lon1 $MaxLon `
        -lat1 $MaxLat `
        -xSteps $LonParts `
        -ySteps $LatParts `
        -mergedPath $rawOsm
    $InputOsm = $rawOsm
}

$translit = @{
    ([string][char]0x0430) = "a"
    ([string][char]0x0431) = "b"
    ([string][char]0x0432) = "v"
    ([string][char]0x0433) = "g"
    ([string][char]0x0434) = "d"
    ([string][char]0x0435) = "e"
    ([string][char]0x0451) = "yo"
    ([string][char]0x0436) = "zh"
    ([string][char]0x0437) = "z"
    ([string][char]0x0438) = "i"
    ([string][char]0x0439) = "y"
    ([string][char]0x043a) = "k"
    ([string][char]0x043b) = "l"
    ([string][char]0x043c) = "m"
    ([string][char]0x043d) = "n"
    ([string][char]0x043e) = "o"
    ([string][char]0x043f) = "p"
    ([string][char]0x0440) = "r"
    ([string][char]0x0441) = "s"
    ([string][char]0x0442) = "t"
    ([string][char]0x0443) = "u"
    ([string][char]0x0444) = "f"
    ([string][char]0x0445) = "kh"
    ([string][char]0x0446) = "ts"
    ([string][char]0x0447) = "ch"
    ([string][char]0x0448) = "sh"
    ([string][char]0x0449) = "shch"
    ([string][char]0x044a) = ""
    ([string][char]0x044b) = "y"
    ([string][char]0x044c) = ""
    ([string][char]0x044d) = "e"
    ([string][char]0x044e) = "yu"
    ([string][char]0x044f) = "ya"
}

$knownStreets = @{
    "polyarnye zori" = "Polyarnye Zori"
    "geroev-severomortsev" = "Geroev-Severomortsev"
    "lenina" = "Lenina"
    "kolsky" = "Kolsky"
    "karla marksa" = "Karla Marksa"
    "vorovskogo" = "Vorovskogo"
    "shmidta" = "Shmidta"
    "chelyuskintsev" = "Chelyuskintsev"
    "kominterna" = "Kominterna"
    "samoilovoi" = "Samoilovoi"
    "papanina" = "Papanina"
    "knipovicha" = "Knipovicha"
    "baumana" = "Baumana"
    "skalnaya" = "Skalnaya"
    "lobova" = "Lobova"
    "zoi kosmodemyanskoy" = "Zoi Kosmodemyanskoy"
    "geroev rybachyego" = "Geroev Rybachyego"
    "aleksandrova" = "Aleksandrova"
    "sverdlova" = "Sverdlova"
    "starostina" = "Starostina"
    "marata" = "Marata"
    "burkova" = "Burkova"
    "egorova" = "Egorova"
    "profsoyuzov" = "Profsoyuzov"
    "pyat uglov" = "Pyat Uglov"
    "murmansk" = "Murmansk"
}

function Convert-CyrillicToLatin([string]$text) {
    if ([string]::IsNullOrWhiteSpace($text)) { return "" }
    $sb = New-Object System.Text.StringBuilder
    foreach ($ch in $text.ToLower().ToCharArray()) {
        $s = [string]$ch
        if ($translit.ContainsKey($s)) {
            [void]$sb.Append($translit[$s])
        } else {
            [void]$sb.Append($ch)
        }
    }
    $result = $sb.ToString() -replace '\s+', ' '
    return [System.Globalization.CultureInfo]::InvariantCulture.TextInfo.ToTitleCase($result.Trim())
}

function Convert-ToEnglishName([string]$ruName) {
    if ([string]::IsNullOrWhiteSpace($ruName)) { return "" }
    $s = $ruName.Trim()
    $latinLower = (Convert-CyrillicToLatin $s).ToLower()

    $suffixType = ""
    if ($latinLower -match '\b(prospekt|pr-?kt\.?)\b') {
        $suffixType = "Avenue"
        $latinLower = [regex]::Replace($latinLower, '\b(prospekt|pr-?kt\.?)\b', ' ')
    } elseif ($latinLower -match '\b(ulitsa|ul\.?)\b') {
        $suffixType = "Street"
        $latinLower = [regex]::Replace($latinLower, '\b(ulitsa|ul\.?)\b', ' ')
    } elseif ($latinLower -match '\b(ploshchad|pl\.?)\b') {
        $suffixType = "Square"
        $latinLower = [regex]::Replace($latinLower, '\b(ploshchad|pl\.?)\b', ' ')
    } elseif ($latinLower -match '\b(pereulok|per\.?)\b') {
        $suffixType = "Lane"
        $latinLower = [regex]::Replace($latinLower, '\b(pereulok|per\.?)\b', ' ')
    } elseif ($latinLower -match '\b(proyezd|proezd)\b') {
        $suffixType = "Passage"
        $latinLower = [regex]::Replace($latinLower, '\b(proyezd|proezd)\b', ' ')
    } elseif ($latinLower -match '\b(naberezhnaya|nab\.?)\b') {
        $suffixType = "Embankment"
        $latinLower = [regex]::Replace($latinLower, '\b(naberezhnaya|nab\.?)\b', ' ')
    } elseif ($latinLower -match '\b(shosse)\b') {
        $suffixType = "Highway"
        $latinLower = [regex]::Replace($latinLower, '\b(shosse)\b', ' ')
    } elseif ($latinLower -match '\b(bulvar|b-r\.?)\b') {
        $suffixType = "Boulevard"
        $latinLower = [regex]::Replace($latinLower, '\b(bulvar|b-r\.?)\b', ' ')
    }

    $clean = ($latinLower -replace '^(g\.?\s*)', '' -replace '\s+', ' ').Trim()
    $base = if ($knownStreets.ContainsKey($clean)) {
        $knownStreets[$clean]
    } elseif ($clean) {
        [System.Globalization.CultureInfo]::InvariantCulture.TextInfo.ToTitleCase($clean)
    } else {
        Convert-CyrillicToLatin $s
    }

    if ($suffixType -and $base -notmatch '\b(Street|Avenue|Square|Lane|Passage|Embankment|Highway|Boulevard)$') {
        return "$base $suffixType".Trim()
    }
    return $base
}

$rawContent = Get-Content -Path $InputOsm -Raw -Encoding UTF8
$sanitizedContent = [regex]::Replace($rawContent, '<!DOCTYPE[^>]*>\s*', '', 'Singleline')

[xml]$xml = New-Object System.Xml.XmlDocument
$xml.LoadXml($sanitizedContent)

if (-not $xml.osm) {
    throw "Root <osm> element not found in $InputOsm"
}

$elements = @()
if ($xml.osm.node) { $elements += $xml.osm.node }
if ($xml.osm.way)  { $elements += $xml.osm.way }
if ($xml.osm.relation) { $elements += $xml.osm.relation }

foreach ($el in $elements) {
    $tags = @($el.tag)
    if (-not $tags.Count) { continue }

    $nameTag = $tags | Where-Object { $_.k -eq "name" } | Select-Object -First 1
    $nameEnTag = $tags | Where-Object { $_.k -eq "name:en" } | Select-Object -First 1

    if ($nameTag -and -not [string]::IsNullOrWhiteSpace($nameTag.v)) {
        $enVal = if ($nameEnTag -and -not [string]::IsNullOrWhiteSpace($nameEnTag.v)) {
            $nameEnTag.v.Trim()
        } else {
            Convert-ToEnglishName $nameTag.v
        }

        if ($enVal) {
            if ($nameEnTag) {
                $nameEnTag.v = $enVal
            } else {
                $newTag = $xml.CreateElement("tag")
                $newTag.SetAttribute("k", "name:en")
                $newTag.SetAttribute("v", $enVal)
                [void]$el.AppendChild($newTag)
            }
        }
    }
}

Save-CleanOsmDocument -doc $xml -targetPath $OutputOsm
Write-Host "Saved: $OutputOsm"