# Runs dev/test-audit.js against apps-script/BillingAudit.gs using Windows' built-in Chakra
# JavaScript engine (no Node needed). Usage: powershell -File dev\run-tests.ps1 [path\to\Detailed.csv]
# The tests read dev/fixtures/clockify-sample-october-2026.csv: a made-up Clockify "Detailed" export
# (fictional customers and users) built to trigger every audit check.
param([string]$Csv)
$root = Split-Path -Parent $PSScriptRoot
if (-not $Csv) { $Csv = Join-Path $PSScriptRoot 'fixtures\clockify-sample-october-2026.csv' }
if (-not (Test-Path $Csv)) { Write-Host "Test data not found: $Csv"; exit 1 }
$src = @'
using System; using System.Runtime.InteropServices;
public static class JsRt {
  [DllImport("chakra.dll")] static extern int JsCreateRuntime(int attributes, IntPtr threadService, out IntPtr runtime);
  [DllImport("chakra.dll")] static extern int JsCreateContext(IntPtr runtime, out IntPtr context);
  [DllImport("chakra.dll")] static extern int JsSetCurrentContext(IntPtr context);
  [DllImport("chakra.dll", CharSet=CharSet.Unicode)] static extern int JsRunScript(string script, IntPtr sourceContext, string sourceUrl, out IntPtr result);
  [DllImport("chakra.dll")] static extern int JsConvertValueToString(IntPtr value, out IntPtr stringValue);
  [DllImport("chakra.dll")] static extern int JsStringToPointer(IntPtr value, out IntPtr stringValue, out UIntPtr length);
  [DllImport("chakra.dll")] static extern int JsGetAndClearException(out IntPtr exception);
  [DllImport("chakra.dll")] static extern int JsDisposeRuntime(IntPtr runtime);
  public static string Run(string script) {
    IntPtr rt, ctx, res;
    int e = JsCreateRuntime(0, IntPtr.Zero, out rt); if (e != 0) return "createRuntime error " + e;
    e = JsCreateContext(rt, out ctx); if (e != 0) return "createContext error " + e;
    JsSetCurrentContext(ctx);
    e = JsRunScript(script, IntPtr.Zero, "test", out res);
    string output;
    if (e != 0) { IntPtr ex; JsGetAndClearException(out ex); output = "SCRIPT ERROR " + e + ": " + ToStr(ex); }
    else output = ToStr(res);
    JsSetCurrentContext(IntPtr.Zero); JsDisposeRuntime(rt);
    return output;
  }
  static string ToStr(IntPtr v) {
    IntPtr s; if (JsConvertValueToString(v, out s) != 0) return "<unconvertible>";
    IntPtr p; UIntPtr len; JsStringToPointer(s, out p, out len);
    return Marshal.PtrToStringUni(p, (int)len.ToUInt32());
  }
}
'@
if (-not ('JsRt' -as [type])) { Add-Type -TypeDefinition $src }
$rowsJson = Import-Csv -Path $Csv -Encoding UTF8 | ConvertTo-Json -Compress -Depth 3
$code = "var ROWS = $rowsJson;`n" +
  [IO.File]::ReadAllText((Join-Path $root 'apps-script\BillingAudit.gs')) + "`n" +
  [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'test-audit.js'))
[JsRt]::Run($code)
