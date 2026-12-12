# Builds docs/sample.xlsx: an importable Clients tab with made-up customers, one for each billing type.
# Same columns, dropdowns, and formatting as the real Clients tab. Uses Excel through COM.
# Usage: powershell -File dev\build-sample.ps1 [-Out "C:\...\sample.xlsx"]
param([string]$Out = (Join-Path (Split-Path -Parent $PSScriptRoot) 'docs\sample.xlsx'))
$ErrorActionPreference = 'Stop'

function Rgb([int]$r, [int]$g, [int]$b) { return $r + 256 * $g + 65536 * $b }
function ColLetter([int]$n) { $s = ''; while ($n -gt 0) { $m = ($n - 1) % 26; $s = [char](65 + $m) + $s; $n = [math]::Floor(($n - 1) / 26) }; return $s }
function D([int]$y, [int]$m, [int]$d) { return (Get-Date -Year $y -Month $m -Day $d).Date.ToOADate() }

$headers = @('Customer', 'Active', 'Clockify client', 'Other names', 'Billing ID', 'Remit #', 'Billing type',
  'Hourly rate', 'Flat monthly amount', 'Expected hrs/month', 'Contract end', 'Contract status',
  'Contract terms', 'Contact', 'Email', 'Notes')
$widths = @(30, 8, 18, 14, 10, 8, 12, 11, 12, 11, 11, 15, 26, 26, 40, 50)

# Made-up customers. Columns in the same order as $headers. $null = leave blank.
$rows = @(
  @('Maple Grove School District', 'Yes', 'Maple Grove', 'MGSD', '1001', '0', 'Hourly', 85, $null, 20, (D 2027 6 30), 'Active',
    '5 hrs/week during the school year', 'Jordan Lee, Casey Morgan', 'jlee@maplegrove.example.org, cmorgan@maplegrove.example.org',
    'Hourly customer with two contacts. Names and emails are in the same order.'),
  @('Riverside Academy', 'Yes', 'Riverside', 'RA', '1002', '0', 'Flat', $null, 6000, 80, (D 2027 6 30), 'Active',
    'Up to 80 hrs/month for a flat fee', 'Taylor Brooks', 'tbrooks@riverside.example.org',
    'Flat fee. The month tab shows hours for reference; the amount is always the flat fee.'),
  @('Town of Hillcrest', 'Yes', 'Hillcrest', '', '1003', '2', 'Hourly', 95, $null, 8, $null, 'Month to month',
    '8 hrs/month', 'Morgan Diaz', 'mdiaz@hillcrest.example.gov',
    'Remit # 2 shows on the month tab as "1003 / Remit 2".'),
  @('Lakeview Public Library', 'Yes', '', 'Library', '1004', '', 'Hourly', 75, $null, $null, (D 2025 6 30), 'Expired',
    '', 'Avery Kim', 'akim@lakeview.example.org',
    'Clockify client is blank because the Clockify name matches Customer. Blank Remit # counts as 0. A past Contract end turns red.'),
  @('Regional Planning Council', 'Yes', 'RPC', '', '1005', '0', 'Track only', $null, $null, 4, $null, 'Not needed',
    'Included in another contract', '', '',
    'Track only: hours are audited and listed, but never billed.'),
  @('Partner Vendor', 'Yes', '', '', '1006', '0', 'Other', $null, $null, $null, $null, '',
    'Commission on regional sales', 'Riley Chen', 'rchen@vendor.example.com',
    'Other: not billed from Clockify hours. Add it to the month tab by hand and type the amount.'),
  @('Internal', 'Yes', 'Internal', '', '', '', 'Ignore', $null, $null, $null, $null, '',
    '', '', '',
    'Ignore: your own internal time in Clockify. Never audited or billed.'),
  @('Former Customer', 'No', '', '', '1007', '0', 'Hourly', 85, $null, $null, (D 2024 6 30), 'Expired',
    '', '', '',
    'No longer a customer. Set Active to No instead of deleting the row.')
)

$cols = $headers.Count
$n = $rows.Count
$last = $n + 1
$L = @{}; for ($j = 0; $j -lt $cols; $j++) { $L[$headers[$j]] = ColLetter ($j + 1) }
$lastL = ColLetter $cols

if (Test-Path $Out) { throw "$Out already exists. Delete or rename it first." }
$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false; $xl.DisplayAlerts = $false; $xl.ScreenUpdating = $false
try {
  $wb = $xl.Workbooks.Add()
  while ($wb.Worksheets.Count -gt 1) { $wb.Worksheets.Item($wb.Worksheets.Count).Delete() }
  $ws = $wb.Worksheets.Item(1)
  $ws.Name = 'Clients'
  $ws.Cells.Font.Name = 'Arial'; $ws.Cells.Font.Size = 10
  foreach ($h in 'Billing ID', 'Remit #') { $ws.Range("$($L[$h]):$($L[$h])").NumberFormat = '@' }

  $arr = New-Object 'object[,]' $last, $cols
  for ($j = 0; $j -lt $cols; $j++) { $arr[0, $j] = $headers[$j] }
  for ($i = 0; $i -lt $n; $i++) {
    for ($j = 0; $j -lt $cols; $j++) {
      $v = $rows[$i][$j]
      $arr[($i + 1), $j] = if (($v -is [string]) -and $v -eq '') { $null } else { $v }
    }
  }
  $ws.Range("A1:$lastL$last").Value2 = $arr

  $hdr = $ws.Range("A1:$($lastL)1")
  $hdr.Font.Bold = $true; $hdr.Interior.Color = (Rgb 241 243 244); $hdr.WrapText = $true; $hdr.VerticalAlignment = -4108
  foreach ($h in 'Hourly rate', 'Flat monthly amount') { $ws.Range("$($L[$h])2:$($L[$h])500").NumberFormat = '"$"#,##0.00' }
  $ws.Range("$($L['Expected hrs/month'])2:$($L['Expected hrs/month'])500").NumberFormat = '0.00'
  $ws.Range("$($L['Contract end'])2:$($L['Contract end'])500").NumberFormat = 'm/d/yyyy'
  $ws.Range("A2:$lastL$last").VerticalAlignment = -4160
  foreach ($h in 'Contract terms', 'Email', 'Notes') { $ws.Range("$($L[$h])2:$($L[$h])$last").WrapText = $true }
  $rules = $ws.Range("A1:$lastL$last")
  foreach ($b in 9, 12) { $rules.Borders.Item($b).LineStyle = 1; $rules.Borders.Item($b).Color = (Rgb 218 220 224) }
  for ($j = 0; $j -lt $cols; $j++) { $ws.Columns.Item($j + 1).ColumnWidth = $widths[$j] }
  $ws.Range("A2:$lastL$last").Rows.AutoFit() | Out-Null
  $ws.Rows.Item(1).RowHeight = 28

  $lists = @{ 'Active' = 'Yes,No'; 'Billing type' = 'Hourly,Flat,Track only,Other,Ignore'
    'Contract status' = 'Active,Expired,Not on file,Month to month,Not needed' }
  foreach ($h in $lists.Keys) {
    $v = $ws.Range("$($L[$h])2:$($L[$h])500").Validation
    $v.Delete(); $v.Add(3, 1, 1, $lists[$h]) | Out-Null
  }
  $m = $L['Contract end']
  $fc = $ws.Range("$($m)2:$($m)500").FormatConditions.Add(2, [Type]::Missing, "=AND(ISNUMBER(`$$($m)2),`$$($m)2<TODAY())")
  $fc.Font.Color = (Rgb 197 34 31); $fc.Interior.Color = (Rgb 252 232 230)

  $ws.Activate()
  $xl.ActiveWindow.SplitRow = 1; $xl.ActiveWindow.SplitColumn = 1; $xl.ActiveWindow.FreezePanes = $true
  $ws.Range('A2').Select() | Out-Null
  $wb.SaveAs($Out, 51)
  "Saved $Out ($n sample customers)"
}
finally {
  if ($wb) { $wb.Close($false) }
  $xl.Quit()
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl)
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
