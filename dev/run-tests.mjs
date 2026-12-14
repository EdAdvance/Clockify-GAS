// Runs dev/test-audit.js against apps-script/BillingAudit.gs on Node (V8, the engine Apps Script uses).
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { parse } from 'csv-parse/sync';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const rows = parse(read('dev/fixtures/clockify-sample-october-2026.csv'), { columns: true, bom: true, skip_empty_lines: true });
const output = runInNewContext(
  `var ROWS = ${JSON.stringify(rows)};\n${read('apps-script/BillingAudit.gs')}\n${read('dev/test-audit.js')}`,
  { console },
);
console.log(output);
const [, passed, failed] = /(\d+) passed, (\d+) failed\s*$/.exec(output) || [];
process.exitCode = Number(passed) > 0 && failed === '0' ? 0 : 1;
