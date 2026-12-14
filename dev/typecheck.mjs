// Checks apps-script/BillingAudit.gs against the Apps Script type definitions. tsc skips .gs files, so it checks a .js copy.
import { copyFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const path = p => fileURLToPath(new URL(`../${p}`, import.meta.url));
const copy = path('node_modules/.cache/typecheck/BillingAudit.js');
mkdirSync(path('node_modules/.cache/typecheck'), { recursive: true });
copyFileSync(path('apps-script/BillingAudit.gs'), copy);
const tsc = spawnSync(process.execPath, [path('node_modules/typescript/bin/tsc'), '--noEmit', '--pretty', 'false',
  '--allowJs', '--checkJs', '--strict', 'false', '--target', 'es2022', '--lib', 'es2022', '--types', 'google-apps-script', copy],
{ encoding: 'utf8' });
if (tsc.error) throw tsc.error;
process.stdout.write((tsc.stdout + tsc.stderr).replace(/\S*BillingAudit\.js/g, 'apps-script/BillingAudit.gs'));
process.exitCode = tsc.status;
