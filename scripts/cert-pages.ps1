# Reads page numbers of bookmarks (cp_<n>) from a docx using Word. Called by cert-ai.cjs.
# Keep this file ASCII only. The docx is a temporary copy; it is opened and closed without saving.
param([string]$doc, [string]$ids, [string]$out)
$ErrorActionPreference = 'Stop'
$lines = New-Object System.Collections.Generic.List[string]
$w = New-Object -ComObject Word.Application
$own = $true
try {
  # If this attached to a Word the user is working in, leave it alone.
  if ($w.Documents.Count -gt 0) { $own = $false; throw 'Word is busy with open documents' }
  $w.Visible = $false
  $w.DisplayAlerts = 0
  # Open editable (not read-only): read-only opens in reading view and reports wrong page counts.
  $d = $w.Documents.Open($doc, $false, $false, $false)
  try {
    try { if ($w.ActiveWindow.View.Type -ne 3) { $w.ActiveWindow.View.Type = 3 } } catch {}
    $d.Repaginate()
    $lines.Add("TOTAL`t" + $d.ComputeStatistics(2))
    foreach ($i in $ids.Split(',')) {
      $n = 'cp_' + $i
      if ($d.Bookmarks.Exists($n)) { $lines.Add($i + "`t" + $d.Bookmarks.Item($n).Range.Information(3)) }
    }
  } finally { $d.Close($false) }
} finally {
  if ($own) { $w.Quit([ref]0) }
  [System.IO.File]::WriteAllLines($out, $lines)
}
