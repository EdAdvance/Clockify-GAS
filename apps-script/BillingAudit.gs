// Clockify time audit and monthly billing for Google Sheets. Setup: docs/SETUP.md.

const SETTINGS = {
  FISCAL_YEAR_START_MONTH: 1,   // 1 = January. Year-to-date pace and month tab names count from here.
  BILLABLE_ONLY: false,         // true = Hourly customers count only time marked billable in Clockify.
  LONG_ENTRY_HOURS: 9,          // Longer entries get a Review flag.
  DETAIL_WORDS_FIX: 2,          // A description with fewer real words is Fix.
  DETAIL_WORDS_OK: 3,           // Fewer than this (but at least DETAIL_WORDS_FIX) is Review.
  MONTH_VARIANCE_NOTE: 0.5,     // Note a month 50% or more above or below expected.
  FYTD_PACE_LOW: 0.85,          // Note year-to-date hours under 85% of expected...
  FYTD_PACE_HIGH: 1.15,         // ...or over 115%.
  MAX_RUN_MINUTES: 5,           // Stop a stuck pull after this long.
  // Words that don't count as detail in a description.
  FILLER_WORDS: [
    'on', 'site', 'onsite', 'on-site', 'remote', 'remotely', 'support', 'supported',
    'visit', 'visited', 'visits', 'bi-weekly', 'biweekly', 'weekly', 'monthly',
    'travel', 'traveled', 'misc', 'miscellaneous', 'general', 'work', 'worked', 'working',
    'and', 'the', 'for', 'with', 'to', 'of', 'a', 'an', 'at', 'in', 'day', 'time',
  ],
  INVOICE_EMAIL_SUBJECT: 'Invoice',
  INVOICE_CC: '',               // Copied on every invoice draft. Separate addresses with commas.
  INVOICE_BCC: '',
  KICKBACK_CC: '',
  KICKBACK_BCC: '',
  EMAIL_SIGNATURE: '',          // Used when your Gmail signature can't be read. \n starts a new line.
};

const CLIENTS_TAB = 'Clients';
const TABS = { SUMMARY: 'Audit Summary', ENTRIES: 'Audit Entries', SNAPSHOT: '_Snapshot' };
const BILLING_TYPES = ['Hourly', 'Flat', 'Track only', 'Other', 'Ignore'];
const WRITES_HOURS = ['Hourly', 'Flat', 'Track only'];
const ENTRY_STATUSES = ['OK', 'Kick back', 'Fixed'];
const CLIENT_STATUSES = ['OK', 'Follow up'];
const CLOCKIFY_API = 'https://api.clockify.me/api/v1';
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

const CLIENT_COLS = {
  customer: 'Customer', active: 'Active', clockify: 'Clockify client', aliases: 'Other names',
  billing: 'Billing type', expected: 'Expected hrs/month',
  contractEnd: 'Contract end', contractStatus: 'Contract status', contact: 'Contact', email: 'Email',
};

const MONTH_HEADERS = ['Customer', 'Billing ID', 'Billing type', 'Hours this month', 'Rate', 'Amount',
  'Invoice this month?', 'Batch #', 'Invoice #', 'Email drafted', 'Note'];
const MONTH_WIDTHS = [280, 120, 85, 75, 85, 90, 80, 80, 90, 110, 300];
const MONTH_LOOKUP_COLS = { id: 'Billing ID', type: 'Billing type', rate: 'Rate', amount: 'Amount' };
const SUMMARY_HEADERS = ['Customer', 'Clockify client', 'Billing', 'Hours this month', 'Expected',
  'Difference', 'Last month', 'Year to date', 'YTD expected', 'YTD pace', 'Entries', 'To fix',
  'To review', 'New or changed', 'Notes', 'Check', 'Status', 'Your note'];
const ENTRY_HEADERS = ['Severity', 'Issues', 'Date', 'Day', 'Client', 'User', 'Start', 'End',
  'Hours', 'Description', 'Since last pull', 'Status', 'Your note', 'Entry ID', 'User email'];
const HEADER_ROW = 3;

const COLOR_FIX = '#fce8e6';
const COLOR_REVIEW = '#fef7e0';
const COLOR_HEADER = '#f1f3f4';
const COLOR_RULE = '#dadce0';
const COLOR_MUTED = '#5f6368';
const COLOR_RED = '#c5221f';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Billing')
    .addItem('Pull and audit a month', 'pullAndAudit')
    .addItem('Draft kick-back emails', 'draftKickbacks')
    .addItem('Write hours to month tab', 'writeHoursToMonthTab')
    .addItem('Add a customer to month tab', 'addCustomerToMonthTab')
    .addItem('Draft invoice emails', 'draftInvoiceEmails')
    .addSeparator()
    .addItem('Check Clients tab against Clockify', 'checkClientsAgainstClockify')
    .addItem('Set Clockify API key', 'setApiKey')
    .addItem('Test Clockify connection', 'testConnection')
    .addToUi();
}

// Run once from the editor to grant permissions. It shows no dialogs, so it can't hang.
function authorize() {
  SpreadsheetApp.getActive().getName();
  PropertiesService.getUserProperties().getKeys();
  CacheService.getDocumentCache();
  GmailApp.getAliases();
  UrlFetchApp.getRequest(CLOCKIFY_API + '/user');
  console.log('Authorized. Close the editor and use the Billing menu in the spreadsheet.');
}

function setApiKey() {
  const ui = SpreadsheetApp.getUi();
  const resp = ui.prompt('Clockify API key',
    'Paste your Clockify API key. It is stored in your own Google account settings for this script, ' +
    'not in the spreadsheet, so other editors cannot see it.', ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  const key = resp.getResponseText().trim();
  if (!key) return;
  const userProps = PropertiesService.getUserProperties();
  const oldKey = userProps.getProperty('CLOCKIFY_API_KEY');
  userProps.setProperty('CLOCKIFY_API_KEY', key);
  try {
    const me = clockifyFetch_('/user');
    const wid = me.activeWorkspace || me.defaultWorkspace;
    PropertiesService.getDocumentProperties().setProperty('CLOCKIFY_WORKSPACE_ID', wid);
    CacheService.getDocumentCache().remove('lookups_' + wid);
    const ws = clockifyFetch_('/workspaces').filter(w => w.id === wid)[0];
    ui.alert('Key saved', `Connected as ${me.name} to the "${ws ? ws.name : wid}" workspace.`, ui.ButtonSet.OK);
  } catch (e) {
    if (oldKey) userProps.setProperty('CLOCKIFY_API_KEY', oldKey); else userProps.deleteProperty('CLOCKIFY_API_KEY');
    ui.alert('That key did not work', String(e.message || e), ui.ButtonSet.OK);
  }
}

function testConnection() {
  const ui = SpreadsheetApp.getUi();
  try {
    const me = clockifyFetch_('/user');
    const wid = getWorkspaceId_();
    const ws = clockifyFetch_('/workspaces').filter(w => w.id === wid)[0];
    const lookups = getLookups_(wid, true);
    const clientNames = Object.keys(lookups.clients).map(id => lookups.clients[id]).sort();
    ui.alert('Clockify connection works',
      `Signed in as ${me.name}, workspace "${ws ? ws.name : wid}".\n\n` +
      `Users whose time will be pulled (${lookups.users.length}): ${lookups.users.map(u => u.name).join(', ')}\n\n` +
      `Clients (${clientNames.length}): ${clientNames.join(', ')}\n\n` +
      `Projects: ${Object.keys(lookups.projects).length}`, ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Clockify connection failed', String(e.message || e), ui.ButtonSet.OK);
  }
}

function checkClientsAgainstClockify() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  try {
    const clients = readClients_(ss, ss.getSpreadsheetTimeZone());
    const lookups = getLookups_(getWorkspaceId_(), true);
    const clockifyNames = {};
    Object.keys(lookups.clients).forEach(id => { clockifyNames[norm_(lookups.clients[id])] = lookups.clients[id]; });
    const unmapped = Object.keys(clockifyNames).filter(k => !clients.byClockify[k]).map(k => clockifyNames[k]).sort();
    const unknown = clients.rows.filter(r => r.clockifyClient && !clockifyNames[norm_(r.clockifyClient)])
      .map(r => `${r.customer} ("${r.clockifyClient}")`);
    ui.alert('Clients tab vs. Clockify',
      (unmapped.length
        ? `Clockify clients with no row on the Clients tab (${unmapped.length}):\n${unmapped.join('\n')}\n\n` +
          'For each, put its name in the "Clockify client" column of the right customer, or add a row. ' +
          'For internal clients, add a row with Billing type "Ignore".\n\n'
        : 'Every Clockify client is on the Clients tab.\n\n') +
      (unknown.length ? `Clockify client names on the Clients tab that Clockify doesn't have:\n${unknown.join('\n')}` : ''),
      ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Check failed', String(e.message || e), ui.ButtonSet.OK);
  }
}

function pullAndAudit() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  const tz = ss.getSpreadsheetTimeZone();
  const picked = askMonth_(ui, tz, 'Pull and audit a month');
  if (!picked) return;
  const fi = fiscalInfo_(picked.year, picked.month, SETTINGS);
  const fmt = (d, p) => Utilities.formatDate(d, tz, p);
  const localDate = (ym) => Utilities.parseDate(`${ym.year}-${pad2_(ym.month)}-01 00:00:00`, tz, 'yyyy-MM-dd HH:mm:ss');
  const run = startRun_(ss, `Audit ${fi.label}`);

  let summaryText;
  try {
    run.note('Reading the Clients tab');
    const clients = readClients_(ss, tz);

    run.note('Loading Clockify users, clients and projects');
    const wid = getWorkspaceId_();
    let lookups = getLookups_(wid, false, run);
    run.note(`Found ${lookups.users.length} Clockify users and ${Object.keys(lookups.projects).length} projects`);
    const monthStart = localDate(fi);
    const fetchStart = localDate(fi.fyStartKey < fi.prevKey ? fi.fyStart : fi.prev);
    const fetchEnd = localDate(fi.next);
    const fetched = fetchEntries_(wid, lookups, fetchStart, fetchEnd, run);
    const entries = fetched.entries;
    const warnings = fetched.warnings;
    if (fetched.unknownProjects) {
      // Lookups are cached, so a project created since then needs one refresh.
      run.note('Refreshing Clockify projects');
      lookups = getLookups_(wid, true, run);
      entries.forEach(e => {
        const p = e.projectId ? lookups.projects[e.projectId] : null;
        if (p) { e.projectName = p.name; e.clientName = p.clientName; }
      });
    }

    run.note(`Checking ${entries.length} entries`);
    localize_(entries, fmt);
    auditEntries_(entries, clients, SETTINGS);
    const monthEntries = entries.filter(e => e.monthKey === fi.monthKey && !isIgnored_(e, clients));
    const snapshot = readSnapshot_(ss, fi.monthKey);
    const diff = diffSnapshot_(snapshot, monthEntries);
    const rows = summarizeClients_(entries, { fi: fi, clients: clients, monthStart: monthStart, settings: SETTINGS });

    run.note('Writing the audit tabs');
    const docProps = PropertiesService.getDocumentProperties();
    const sameMonth = docProps.getProperty('AUDIT_MONTH') === fi.monthKey;
    // Unset until every tab is written, so a pull that fails here can't leave tabs labeled as another month.
    if (!sameMonth) docProps.deleteProperty('AUDIT_MONTH');
    const pulledAt = fmt(new Date(), 'M/d/yyyy h:mm a');
    const totalHours = monthEntries.reduce((t, e) => t + e.hours, 0);
    const changeText = diff.firstPull ? 'first pull for this month' :
      `since last pull: ${diff.newCount} new, ${diff.changedCount} changed, ${diff.deletedCount} deleted`;
    const subtitle = `Pulled ${pulledAt}  |  ${monthEntries.length} entries, ${round2_(totalHours)} hrs  |  ${changeText}` +
      (warnings.length ? '  |  ' + warnings.join(' ') : '');
    writeSummaryTab_(ss, fi, rows, subtitle, sameMonth);
    writeEntriesTab_(ss, fi, monthEntries, subtitle, sameMonth);
    writeSnapshot_(ss, fi.monthKey, monthEntries);
    docProps.setProperty('AUDIT_MONTH', fi.monthKey);
    ss.setActiveSheet(ss.getSheetByName(TABS.SUMMARY));

    const fixCount = monthEntries.filter(e => e.severity === 'Fix').length;
    const reviewCount = monthEntries.filter(e => e.severity === 'Review').length;
    const checkCount = rows.filter(r => r.needsCheck).length;
    summaryText = `${monthEntries.length} entries, ${round2_(totalHours)} hrs. ${fixCount} to fix, ${reviewCount} to review, ` +
      `${checkCount} clients to check.` + (warnings.length ? ' ' + warnings.join(' ') : '');
    run.note(`Done: ${summaryText}`);
  } catch (e) {
    console.error(e && e.stack ? e.stack : e);
    ui.alert('Pull and audit stopped', `${e.message || e}\n\nLast step: ${run.step} (after ${run.seconds()} seconds)`, ui.ButtonSet.OK);
    return;
  }
  // A toast, not a dialog, so the run finishes even if nobody is watching.
  ss.toast(summaryText, `${fi.label} audit ready`, 30);
}

function startRun_(ss, title) {
  const started = Date.now();
  const run = {
    step: 'starting',
    seconds: () => Math.round((Date.now() - started) / 1000),
    note: msg => {
      run.step = msg;
      console.log(`[${run.seconds()}s] ${msg}`);
      ss.toast(msg, title, 60);
      run.check();
    },
    check: () => {
      if (Date.now() - started > SETTINGS.MAX_RUN_MINUTES * 60000) {
        throw new Error(`Stopped after ${SETTINGS.MAX_RUN_MINUTES} minutes. A pull normally takes under a minute, ` +
          'so something is wrong; the step below shows where.');
      }
    },
  };
  return run;
}

function draftKickbacks() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  const sheet = ss.getSheetByName(TABS.ENTRIES);
  const monthKey = PropertiesService.getDocumentProperties().getProperty('AUDIT_MONTH');
  if (!sheet || !monthKey || sheet.getLastRow() <= HEADER_ROW) {
    ui.alert('Run Billing > Pull and audit a month first.');
    return;
  }
  const fi = fiscalInfo_(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)), SETTINGS);
  const c = colIndex_(ENTRY_HEADERS);
  const values = sheet.getRange(HEADER_ROW + 1, 1, sheet.getLastRow() - HEADER_ROW, ENTRY_HEADERS.length).getDisplayValues();
  const byUser = {};
  const missingEmail = [];
  values.forEach((v, i) => {
    const status = v[c['Status']];
    const include = status === 'Kick back' || (v[c['Severity']] === 'Fix' && status === '');
    if (!include) return;
    const email = v[c['User email']];
    if (!email) { missingEmail.push(v[c['User']]); return; }
    (byUser[email] = byUser[email] || { name: v[c['User']], rows: [] }).rows.push({ i: i, v: v });
  });
  const emails = Object.keys(byUser);
  if (!emails.length) {
    ui.alert('Nothing to kick back', 'No entries are marked Fix (without a status) or "Kick back".', ui.ButtonSet.OK);
    return;
  }
  const copy = copyOptions_(SETTINGS, 'KICKBACK');
  if (copy.error) { ui.alert(copy.error); return; }
  const preview = emails.map(e => `${byUser[e].name}: ${byUser[e].rows.length} entries`).join('\n');
  const ok = ui.alert('Create Gmail drafts?',
    'This creates one draft per Clockify user in your Gmail Drafts folder. Nothing is sent.\n\n' +
    (copy.summary ? `${copy.summary}\n\n` : '') + preview, ui.ButtonSet.OK_CANCEL);
  if (ok !== ui.Button.OK) return;

  const statusCol = c['Status'] + 1;
  const signature = getSignature_();
  emails.forEach(email => {
    const t = byUser[email];
    const first = String(t.name).split(' ')[0];
    const cells = (v) => [v[c['Date']], v[c['Client']], `${v[c['Start']]} to ${v[c['End']]}`, v[c['Hours']],
      v[c['Description']], v[c['Issues']]];
    const body = kickbackEmail_(first, fi.label, t.rows.map(r => cells(r.v)), signature);
    GmailApp.createDraft(email, `Clockify entries to update for ${fi.label}`, body.text, Object.assign({ htmlBody: body.html }, copy.opts));
    t.rows.forEach(r => {
      if (r.v[c['Status']] === '') sheet.getRange(HEADER_ROW + 1 + r.i, statusCol).setValue('Kick back');
    });
  });
  ui.alert('Drafts created',
    `${emails.length} draft(s) are in your Gmail Drafts folder for review. Those entries are now marked "Kick back".` +
    (signature.text ? '' : '\n\nNo signature was added. See "Email signature" in TROUBLESHOOTING.md.') +
    (missingEmail.length ? `\n\nSkipped (no email on file): ${missingEmail.join(', ')}` : ''), ui.ButtonSet.OK);
}

function writeHoursToMonthTab() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  const docProps = PropertiesService.getDocumentProperties();
  const monthKey = docProps.getProperty('AUDIT_MONTH');
  const summary = ss.getSheetByName(TABS.SUMMARY);
  if (!monthKey || !summary || summary.getLastRow() <= HEADER_ROW) {
    ui.alert('Run Billing > Pull and audit a month first.');
    return;
  }
  const fi = fiscalInfo_(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)), SETTINGS);
  let clients;
  try { clients = readClients_(ss, ss.getSpreadsheetTimeZone()); } catch (e) { ui.alert(String(e.message || e)); return; }
  const tab = findMonthTab_(ss, fi);
  if (tab && !isMonthLayout_(tab)) { ui.alert(notMonthLayoutText_(tab.getName())); return; }

  const entries = ss.getSheetByName(TABS.ENTRIES);
  let open = 0;
  if (entries && entries.getLastRow() > HEADER_ROW) {
    const ec = colIndex_(ENTRY_HEADERS);
    entries.getRange(HEADER_ROW + 1, 1, entries.getLastRow() - HEADER_ROW, ENTRY_HEADERS.length).getDisplayValues()
      .forEach(v => { if (v[ec['Severity']] === 'Fix' && v[ec['Status']] !== 'OK' && v[ec['Status']] !== 'Fixed') open++; });
  }

  const sc = colIndex_(SUMMARY_HEADERS);
  const audit = {};
  const unmapped = [];
  summary.getRange(HEADER_ROW + 1, 1, summary.getLastRow() - HEADER_ROW, SUMMARY_HEADERS.length).getValues().forEach(v => {
    const hours = Number(v[sc['Hours this month']]) || 0;
    if (!v[sc['Customer']]) { if (hours > 0) unmapped.push(v[sc['Clockify client']]); return; }
    const k = norm_(v[sc['Customer']]);
    audit[k] = audit[k] || { name: v[sc['Customer']], billing: v[sc['Billing']], hours: 0 };
    audit[k].hours += hours;
  });

  const current = tab ? readMonthRows_(tab) : [];
  const written = JSON.parse(docProps.getProperty('WRITTEN_' + fi.monthKey) || '{}');
  const plan = planMonthRows_(current, audit, written);
  if (!plan.changes.length) {
    ui.alert('No changes', `"${fi.tabName}" already matches the audit.` +
      (unmapped.length ? `\n\nClockify clients with hours that aren't on the Clients tab: ${unmapped.join(', ')}` : ''), ui.ButtonSet.OK);
    return;
  }
  const stray = tab && monthTabStray_(tab);
  if (stray) { ui.alert(stray); return; }
  const ok = ui.alert(`${tab ? 'Update' : 'Create'} "${fi.tabName}"?`,
    (open ? `Heads up: ${open} entries marked Fix are not resolved yet.\n\n` : '') +
    plan.changes.join('\n') +
    (unmapped.length ? `\n\nNot added (not on the Clients tab yet): ${unmapped.join(', ')}` : ''), ui.ButtonSet.OK_CANCEL);
  if (ok !== ui.Button.OK) return;

  const sheet = tab || ss.insertSheet(fi.tabName, ss.getNumSheets());
  if (!tab) writeMonthHeader_(sheet);
  writeMonthBlock_(sheet, plan.rows, clients.sheetName);
  docProps.setProperty('WRITTEN_' + fi.monthKey, JSON.stringify(plan.written));
  ss.setActiveSheet(sheet);
  ss.toast(`"${fi.tabName}" now lists ${plan.rows.length} customers.`, 'Billing', 5);
}

function addCustomerToMonthTab() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  const tz = ss.getSpreadsheetTimeZone();
  const picked = askMonth_(ui, tz, 'Add a customer to month tab');
  if (!picked) return;
  const fi = fiscalInfo_(picked.year, picked.month, SETTINGS);
  let clients;
  try { clients = readClients_(ss, tz); } catch (e) { ui.alert(String(e.message || e)); return; }
  const tab = findMonthTab_(ss, fi);
  if (tab && !isMonthLayout_(tab)) { ui.alert(notMonthLayoutText_(tab.getName())); return; }
  const stray = tab && monthTabStray_(tab);
  if (stray) { ui.alert(stray); return; }
  const current = tab ? readMonthRows_(tab) : [];
  const resp = ui.prompt('Add a customer', 'Type the customer name as it appears on the Clients tab (part of the name is fine).',
    ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  const typed = norm_(resp.getResponseText());
  if (!typed) return;
  const found = clients.rows.filter(r => r.billing !== 'Ignore' &&
    (norm_(r.customer) === typed || norm_(r.customer).indexOf(typed) >= 0));
  const exact = found.filter(r => norm_(r.customer) === typed);
  const pick = exact.length ? exact[0] : (found.length === 1 ? found[0] : null);
  if (!pick) {
    ui.alert(found.length ? `More than one customer matches:\n${found.map(r => r.customer).join('\n')}\n\nType more of the name.`
      : 'No customer on the Clients tab matches that.');
    return;
  }
  if (current.some(r => norm_(r.customer) === norm_(pick.customer))) {
    ui.alert(`${pick.customer} is already on "${fi.tabName}".`);
    return;
  }
  const rows = sortMonthRows_(current.concat([{ customer: pick.customer, hours: '', invoice: '', batch: '', invoiceNo: '', emailed: '', note: '' }]));
  const sheet = tab || ss.insertSheet(fi.tabName, ss.getNumSheets());
  if (!tab) writeMonthHeader_(sheet);
  writeMonthBlock_(sheet, rows, clients.sheetName);
  ss.setActiveSheet(sheet);
  ss.toast(`Added ${pick.customer}. Fill in its hours and "Invoice this month?".`, 'Billing', 8);
}

function draftInvoiceEmails() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  const tz = ss.getSpreadsheetTimeZone();
  const picked = askMonth_(ui, tz, 'Draft invoice emails');
  if (!picked) return;
  const fi = fiscalInfo_(picked.year, picked.month, SETTINGS);
  const tab = findMonthTab_(ss, fi);
  if (!tab) {
    ui.alert(`There is no "${fi.tabName}" tab yet. Create it with Billing > Write hours to month tab first.`);
    return;
  }
  if (!isMonthLayout_(tab)) { ui.alert(notMonthLayoutText_(tab.getName())); return; }
  let clients;
  try { clients = readClients_(ss, tz); } catch (e) { ui.alert(String(e.message || e)); return; }

  const c = colIndex_(MONTH_HEADERS);
  const todo = [];
  const already = [];
  const problems = [];
  readMonthRows_(tab).forEach(r => {
    if (String(r.invoice).trim().toLowerCase() !== 'yes') return;
    if (String(r.emailed).trim()) { already.push(r.customer); return; }
    const client = clients.byCustomer[norm_(r.customer)];
    if (!client) { problems.push(`${r.customer}: not on the Clients tab`); return; }
    if (client.badEmails.length) {
      problems.push(`${r.customer}: fix the Email cell on the Clients tab ("${client.badEmails.join('", "')}" isn't an email address)`);
      return;
    }
    if (!client.emails.length) { problems.push(`${r.customer}: no email on the Clients tab`); return; }
    const rcpt = recipients_(client.contacts, client.emails);
    todo.push({ row: r.row, name: r.customer, invoiceNo: r.invoiceNo, to: rcpt.to, note: rcpt.note });
  });
  if (!todo.length) {
    ui.alert('Nothing to draft', 'No customers are marked "Invoice this month? = Yes" without an "Email drafted" date.' +
      (already.length ? `\n\nAlready drafted: ${already.join(', ')}. Clear their "Email drafted" cell to draft again.` : '') +
      (problems.length ? `\n\nSkipped:\n${problems.join('\n')}` : ''), ui.ButtonSet.OK);
    return;
  }
  const copy = copyOptions_(SETTINGS, 'INVOICE');
  if (copy.error) { ui.alert(copy.error); return; }
  const ok = ui.alert('Create invoice email drafts?',
    'Nothing is sent. The drafts have no attachment; attach each invoice PDF in Gmail before sending.\n\n' +
    (copy.summary ? `${copy.summary}\n\n` : '') +
    todo.map(t => `${t.name}${t.invoiceNo ? ` (invoice ${t.invoiceNo})` : ''}\n   To: ${t.to.join(', ')}` +
      (t.note ? `\n   Note: ${t.note}` : '')).join('\n') +
    (problems.length ? `\n\nSkipped:\n${problems.join('\n')}` : ''), ui.ButtonSet.OK_CANCEL);
  if (ok !== ui.Button.OK) return;

  const signature = getSignature_();
  const greeting = greeting_(Number(Utilities.formatDate(new Date(), tz, 'H')));
  const body = invoiceEmail_(greeting, fi.label, signature);
  const stamp = Utilities.formatDate(new Date(), tz, 'M/d/yyyy h:mm a');
  todo.forEach(t => {
    GmailApp.createDraft(t.to.join(', '), SETTINGS.INVOICE_EMAIL_SUBJECT, body.text, Object.assign({ htmlBody: body.html }, copy.opts));
    tab.getRange(t.row, c['Email drafted'] + 1).setValue(stamp);
  });
  ui.alert('Drafts created',
    `${todo.length} draft(s) are in your Gmail Drafts folder. Attach each customer's invoice PDF before sending.\n\n` +
    `They start with "${greeting}," so send them ${greeting === 'Good morning' ? 'before noon' : 'after noon'}, or edit the greeting.` +
    (signature.text ? '' : '\n\nNo signature was added. See "Email signature" in TROUBLESHOOTING.md.') +
    (problems.length ? `\n\nSkipped:\n${problems.join('\n')}` : ''), ui.ButtonSet.OK);
}

function getSignature_() {
  try {
    if (typeof Gmail === 'undefined') {
      console.log('Gmail API service is not turned on, so using EMAIL_SIGNATURE.');
    } else {
      const list = Gmail.Users.Settings.SendAs.list('me').sendAs || [];
      const def = list.filter(s => s.isDefault)[0] || list.filter(s => s.isPrimary)[0];
      if (def && def.signature) return { html: def.signature, text: htmlToText_(def.signature) };
      console.log('No signature is saved in Gmail settings for your default address, so using EMAIL_SIGNATURE.');
    }
  } catch (e) { console.warn('Could not read your Gmail signature, using EMAIL_SIGNATURE instead: ' + e.message); }
  const t = String(SETTINGS.EMAIL_SIGNATURE || '');
  return { html: esc_(t).replace(/\n/g, '<br>'), text: t };
}

function clockifyFetch_(path, params) {
  return clockifyRequest_(path, params).data;
}

function clockifyRequest_(path, params) {
  const key = PropertiesService.getUserProperties().getProperty('CLOCKIFY_API_KEY');
  if (!key) throw new Error('No Clockify API key yet. Use Billing > Set Clockify API key first.');
  const qs = params ? '?' + Object.keys(params).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&') : '';
  const resp = UrlFetchApp.fetch(CLOCKIFY_API + path + qs, { headers: { 'X-Api-Key': key }, muteHttpExceptions: true });
  const code = resp.getResponseCode();
  if (code === 429) {
    throw new Error('Clockify rate limit reached. The Free plan allows 30 requests per hour (a pull uses about 10-15). Wait a while and try again.');
  }
  if (code === 401) throw new Error('Clockify did not accept the API key. Set it again with Billing > Set Clockify API key.');
  if (code >= 300) {
    throw Object.assign(new Error(`Clockify error ${code} on ${path}: ${resp.getContentText().slice(0, 300)}`), { httpCode: code });
  }
  return { data: JSON.parse(resp.getContentText()), headers: resp.getHeaders() };
}

// Trusts the Last-Page header over page size, and stops if a page repeats so it can't loop.
function clockifyPaged_(path, params, pageSize, run) {
  pageSize = pageSize || 200;
  const out = [];
  let prevFirst = null;
  for (let page = 1; page <= 100; page++) {
    if (run) run.check();
    const r = clockifyRequest_(path, Object.assign({}, params || {}, { 'page': page, 'page-size': pageSize }));
    const batch = Array.isArray(r.data) ? r.data : [];
    if (!batch.length) return out;
    const first = JSON.stringify(batch[0] && batch[0].id !== undefined ? batch[0].id : batch[0]);
    if (first === prevFirst) {
      console.warn(`Clockify sent page ${page} of ${path} twice; stopping there.`);
      return out;
    }
    prevFirst = first;
    Array.prototype.push.apply(out, batch);
    const lastPage = r.headers['Last-Page'] || r.headers['last-page'];
    if (lastPage !== undefined ? String(lastPage) === 'true' : batch.length < pageSize) return out;
  }
  throw new Error('Clockify returned too many pages for ' + path);
}

function getWorkspaceId_() {
  const props = PropertiesService.getDocumentProperties();
  let wid = props.getProperty('CLOCKIFY_WORKSPACE_ID');
  if (!wid) {
    const me = clockifyFetch_('/user');
    wid = me.activeWorkspace || me.defaultWorkspace;
    props.setProperty('CLOCKIFY_WORKSPACE_ID', wid);
  }
  return wid;
}

function getLookups_(wid, forceRefresh, run) {
  const cache = CacheService.getDocumentCache();
  const cacheKey = 'lookups_' + wid;
  if (!forceRefresh) {
    const hit = cache.get(cacheKey);
    if (hit) return JSON.parse(hit);
  }
  let users;
  try {
    // ALL includes deactivated users, whose past entries still need billing.
    users = clockifyPaged_(`/workspaces/${wid}/users`, { 'status': 'ALL', 'include-roles': false }, 200, run);
  } catch (e) {
    if (e.httpCode !== 400) throw e;
    users = clockifyPaged_(`/workspaces/${wid}/users`, { 'include-roles': false }, 200, run);
  }
  const clients = {};
  [false, true].forEach(archived => {
    clockifyPaged_(`/workspaces/${wid}/clients`, { archived: archived }, 200, run).forEach(c => { clients[c.id] = c.name; });
  });
  const projects = {};
  // Without "archived", Clockify returns both active and archived projects.
  clockifyPaged_(`/workspaces/${wid}/projects`, {}, 200, run).forEach(p => {
    projects[p.id] = { name: p.name, clientId: p.clientId || '', clientName: p.clientName || clients[p.clientId] || '' };
  });
  const lookups = {
    users: users.map(u => ({ id: u.id, name: u.name || u.email, email: u.email || '' })),
    clients: clients,
    projects: projects,
  };
  try { cache.put(cacheKey, JSON.stringify(lookups), 3600); } catch { /* too large to cache */ }
  return lookups;
}

function fetchEntries_(wid, lookups, start, end, run) {
  const params = { start: isoNoMs_(start), end: isoNoMs_(end) };
  const entries = [];
  const warnings = [];
  let unknownProjects = 0;
  lookups.users.forEach((u, i) => {
    if (run) run.note(`Pulling time for ${u.name} (${i + 1} of ${lookups.users.length})`);
    let list;
    try {
      list = clockifyPaged_(`/workspaces/${wid}/user/${u.id}/time-entries`, params, 500, run);
    } catch (e) {
      if (e.httpCode === 400 || e.httpCode === 403 || e.httpCode === 404) {
        warnings.push(`Skipped ${u.name}: Clockify would not return their entries (${e.httpCode}).`);
        return;
      }
      throw e;
    }
    list.forEach(te => {
      if (!te.timeInterval || !te.timeInterval.start) return;
      if (te.type && te.type !== 'REGULAR') return; // breaks, holidays, time off
      const proj = te.projectId ? lookups.projects[te.projectId] : null;
      if (te.projectId && !proj) unknownProjects++;
      entries.push({
        id: te.id,
        userId: u.id,
        userName: u.name,
        userEmail: u.email,
        projectId: te.projectId || '',
        projectName: proj ? proj.name : '',
        clientName: proj ? proj.clientName : '',
        description: te.description || '',
        billable: te.billable !== false,
        start: new Date(te.timeInterval.start),
        end: te.timeInterval.end ? new Date(te.timeInterval.end) : null,
      });
    });
  });
  return { entries: entries, warnings: warnings, unknownProjects: unknownProjects };
}

function norm_(s) {
  return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').replace(/[\s:.]+$/, '').trim();
}

function str_(v) { return v == null ? '' : String(v).trim(); }

function round2_(n) { return Math.round(n * 100) / 100; }

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

function colIndex_(headers) {
  const out = {};
  headers.forEach((h, i) => { out[h] = i; });
  return out;
}

function fmtPct_(x, signed) {
  const p = Math.round(x * 100);
  return (signed && p > 0 ? '+' : '') + p + '%';
}

function parseNumber_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v == null ? '' : v).replace(/[$,]/g, '').trim();
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

const EMAIL_RE_ = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function parseEmails_(v) {
  return str_(v).split(/[,;\s]+/).map(e => e.trim()).filter(e => EMAIL_RE_.test(e));
}

function badEmails_(v) {
  return str_(v).split(/[,;\s]+/).map(e => e.trim()).filter(e => e && !EMAIL_RE_.test(e));
}

function parseNames_(v) {
  return str_(v).split(/[,;]/).map(n => n.replace(/\s+/g, ' ').trim()).filter(n => n);
}

function recipients_(names, emails) {
  if (!names.length) return { to: emails.slice(), note: '' };
  if (names.length !== emails.length) {
    return { to: emails.slice(), note: `Contact has ${names.length} name(s) but Email has ${emails.length} address(es), so names were left off` };
  }
  return { to: emails.map((e, i) => `"${names[i].replace(/["\\]/g, '')}" <${e}>`), note: '' };
}

function copyOptions_(settings, prefix) {
  const opts = {}, lines = [], bad = [];
  ['CC', 'BCC'].forEach(k => {
    const name = `${prefix}_${k}`;
    badEmails_(settings[name]).forEach(e => bad.push(`${name}: "${e}"`));
    const list = parseEmails_(settings[name]).join(', ');
    if (!list) return;
    opts[k.toLowerCase()] = list;
    lines.push(`${k === 'CC' ? 'Cc' : 'Bcc'}: ${list}`);
  });
  return {
    opts: opts,
    summary: lines.join('\n'),
    error: bad.length ? 'Fix the email address(es) in these settings at the top of the script (Extensions > Apps Script), ' +
      `then run this again:\n${bad.join('\n')}` : '',
  };
}

function buildClients_(header, rows, fmtDate) {
  const h = header.map(norm_);
  const idx = {};
  Object.keys(CLIENT_COLS).forEach(k => { idx[k] = h.indexOf(norm_(CLIENT_COLS[k])); });
  if (idx.customer < 0) throw new Error('The Clients tab needs a "Customer" header in row 1.');
  const get = (r, k) => (idx[k] >= 0 ? r[idx[k]] : '');
  const out = { rows: [], byClockify: {}, byCustomer: {} };
  rows.forEach(r => {
    const customer = str_(get(r, 'customer'));
    if (!customer) return;
    const billing = str_(get(r, 'billing'));
    const contractEnd = get(r, 'contractEnd');
    const row = {
      customer: customer,
      active: str_(get(r, 'active')).toLowerCase() !== 'no',
      clockifyClient: str_(get(r, 'clockify')),
      aliases: str_(get(r, 'aliases')).split(',').map(a => a.trim().toLowerCase()).filter(a => a),
      billing: BILLING_TYPES.filter(t => t.toLowerCase() === billing.toLowerCase())[0] || 'Hourly',
      expected: parseNumber_(get(r, 'expected')),
      contractEnd: contractEnd instanceof Date ? { date: contractEnd, label: fmtDate(contractEnd) } : null,
      contractStatus: str_(get(r, 'contractStatus')),
      contacts: parseNames_(get(r, 'contact')),
      emails: parseEmails_(get(r, 'email')),
      badEmails: badEmails_(get(r, 'email')),
    };
    out.rows.push(row);
    out.byCustomer[norm_(customer)] = row;
    out.byClockify[norm_(row.clockifyClient || customer)] = row;
  });
  return out;
}

function isIgnored_(e, clients) {
  const row = clients.byClockify[norm_(e.clientName)];
  return !!(row && row.billing === 'Ignore');
}

function monthRowFormulas_(r, clientsTabName) {
  const q = "'" + String(clientsTabName).replace(/'/g, "''") + "'!";
  const lk = field => `INDEX(${q}$A:$AZ,MATCH($A${r},${q}$A:$A,0),MATCH("${field}",${q}$1:$1,0))`;
  return {
    id: `=IF($A${r}="","",IFERROR(IF(${lk('Billing ID')}&""="","",${lk('Billing ID')}&" / Remit "&IF(${lk('Remit #')}&""="","0",${lk('Remit #')})),""))`,
    type: `=IF($A${r}="","",IFERROR(${lk('Billing type')}&"",""))`,
    rate: `=IF($A${r}="","",IFERROR(IF($C${r}="Flat",IF(${lk('Flat monthly amount')}="","",${lk('Flat monthly amount')}),` +
      `IF(${lk('Hourly rate')}="","",${lk('Hourly rate')})),""))`,
    amount: `=IF($A${r}="","",IF($C${r}="Flat",N($E${r}),IF($C${r}="Hourly",N($D${r})*N($E${r}),IF($C${r}="Track only",0,""))))`,
  };
}

function monthRowValues_(x, r, clientsTabName) {
  const f = monthRowFormulas_(r, clientsTabName);
  const t = x.typed || {};
  // Typed text goes back as text, so "1006-0" can't turn into a date.
  const pick = k => (k in t ? (typeof t[k] === 'string' ? "'" + t[k] : t[k]) : f[k]);
  return [asText_(x.customer), pick('id'), pick('type'), x.hours === '' ? '' : x.hours, pick('rate'), pick('amount'),
    x.invoice, x.batch, x.invoiceNo, x.emailed, asText_(x.note)];
}

function sortMonthRows_(rows) {
  return rows.slice().sort((a, b) => String(a.customer).toLowerCase().localeCompare(String(b.customer).toLowerCase()));
}

// written: hours the script wrote last time, to tell its rows from rows you added.
function planMonthRows_(current, audit, written) {
  const fmtH = h => (h === '' || h == null ? '(blank)' : String(h));
  const rows = [];
  const changes = [];
  const nextWritten = {};
  const present = {};
  current.forEach(cur => {
    const k = norm_(cur.customer);
    present[k] = true;
    const a = audit[k];
    const row = Object.assign({}, cur);
    // A row the script wrote whose customer left the audit counts as zero hours.
    if (a ? WRITES_HOURS.indexOf(a.billing) >= 0 : k in written) {
      if (a && a.hours > 0) {
        row.hours = round2_(a.hours);
        row.invoice = a.billing === 'Track only' ? 'No' : 'Yes';
        nextWritten[k] = row.hours;
      } else {
        const ours = k in written && String(cur.hours) === String(written[k]);
        const hasYourInfo = [cur.batch, cur.invoiceNo, cur.emailed, cur.note].some(v => str_(v));
        if (ours && !hasYourInfo) { changes.push(`${cur.customer}: removed (no hours this month anymore)`); return; }
        if (ours) changes.push(`${cur.customer}: no hours this month anymore, kept because it has batch, invoice #, email or note info`);
      }
    }
    if (String(cur.hours) !== String(row.hours)) changes.push(`${cur.customer}: hours ${fmtH(cur.hours)} -> ${fmtH(row.hours)}`);
    if (String(cur.invoice) !== String(row.invoice)) changes.push(`${cur.customer}: invoice ${fmtH(cur.invoice)} -> ${row.invoice}`);
    rows.push(row);
  });
  Object.keys(audit).forEach(k => {
    const a = audit[k];
    if (present[k] || !(a.hours > 0) || WRITES_HOURS.indexOf(a.billing) < 0) return;
    const row = {
      customer: a.name, hours: round2_(a.hours), invoice: a.billing === 'Track only' ? 'No' : 'Yes',
      batch: '', invoiceNo: '', emailed: '', note: '',
    };
    nextWritten[k] = row.hours;
    changes.push(`${a.name}: added (${row.hours} hrs${a.billing === 'Flat' ? ', flat fee' : ''}, invoice ${row.invoice})`);
    rows.push(row);
  });
  return { rows: sortMonthRows_(rows), changes: changes, written: nextWritten };
}

function escapeRegex_(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function detailWords_(desc, clientName, clientRow, settings) {
  let s = ' ' + String(desc || '').toLowerCase() + ' ';
  const aliases = [String(clientName || '').toLowerCase()]
    .concat(String(clientName || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4))
    .concat(clientRow ? clientRow.aliases : [])
    .filter(a => a)
    .sort((a, b) => b.length - a.length);
  aliases.forEach(a => {
    s = s.replace(new RegExp('(^|[^a-z0-9])' + escapeRegex_(a) + '(?=[^a-z0-9]|$)', 'g'), '$1 ');
  });
  const filler = {};
  settings.FILLER_WORDS.forEach(w => { filler[w] = true; });
  return (s.match(/[a-z0-9][a-z0-9'/&+.-]*/g) || [])
    .map(w => w.replace(/[.'-]+$/, ''))
    .filter(w => w && !filler[w]);
}

function inQuarterSteps_(start, end) { return Math.round((end.getTime() - start.getTime()) / 1000) % 900 === 0; }

function lengthLabel_(start, end) {
  const secs = Math.round((end.getTime() - start.getTime()) / 1000);
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
  return h + ':' + pad2_(m) + (s ? ':' + pad2_(s) : '');
}

function addFlag_(e, sev, code, text) {
  if (!e.flags.some(f => f.text === text)) e.flags.push({ sev: sev, code: code, text: text });
}

function localize_(entries, fmt) {
  const timeLabel = d => fmt(d, d.getSeconds() ? 'h:mm:ss a' : 'h:mm a');
  entries.forEach(e => {
    e.dateKey = fmt(e.start, 'yyyy-MM-dd');
    e.monthKey = e.dateKey.slice(0, 7);
    e.dateLabel = fmt(e.start, 'M/d/yyyy');
    e.dayLabel = fmt(e.start, 'EEE');
    e.dayNum = Number(fmt(e.start, 'u')); // 1 = Monday ... 7 = Sunday
    e.startLabel = timeLabel(e.start);
    e.endLabel = e.end ? timeLabel(e.end) : 'running';
    e.hours = e.end ? (e.end.getTime() - e.start.getTime()) / 3600000 : 0;
    e.dateSerial = sheetDateSerial_(e.dateKey);
  });
}

// A spreadsheet day number, so the cell is a real date with no time zone shift.
function sheetDateSerial_(dateKey) {
  const p = String(dateKey).split('-').map(Number);
  return Math.round((Date.UTC(p[0], p[1] - 1, p[2]) - Date.UTC(1899, 11, 30)) / 86400000);
}

function sortEntriesByDate_(entries) {
  const text = v => String(v || '').toLowerCase();
  return entries.slice().sort((a, b) => (a.start - b.start) ||
    text(a.clientName).localeCompare(text(b.clientName)) ||
    text(a.userName).localeCompare(text(b.userName)) ||
    String(a.id).localeCompare(String(b.id)));
}

function auditEntries_(entries, clients, settings) {
  entries.forEach(e => { e.flags = []; });

  const byUser = {};
  entries.forEach(e => { (byUser[e.userId] = byUser[e.userId] || []).push(e); });
  Object.keys(byUser).forEach(uid => {
    const list = byUser[uid].slice().sort((a, b) => a.start - b.start);
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.end) continue;
      for (let j = i + 1; j < list.length && list[j].start < a.end; j++) {
        const b = list[j];
        addFlag_(a, 'Fix', 'overlap', `Overlaps ${b.clientName || 'another entry'} ${b.startLabel}-${b.endLabel}`);
        addFlag_(b, 'Fix', 'overlap', `Overlaps ${a.clientName || 'another entry'} ${a.startLabel}-${a.endLabel}`);
      }
    }
  });

  entries.forEach(e => {
    const clientRow = clients.byClockify[norm_(e.clientName)] || null;
    if (!e.end) addFlag_(e, 'Fix', 'running', 'Timer still running');
    if (!e.clientName) addFlag_(e, 'Fix', 'noclient', 'No client or project');

    const words = detailWords_(e.description, e.clientName, clientRow, settings);
    if (!String(e.description).trim()) addFlag_(e, 'Fix', 'vague', 'No description');
    else if (words.length < settings.DETAIL_WORDS_FIX) addFlag_(e, 'Fix', 'vague', 'Description too vague: say what was done');
    else if (words.length < settings.DETAIL_WORDS_OK) addFlag_(e, 'Review', 'short', 'Short description');

    if (e.end && !inQuarterSteps_(e.start, e.end)) {
      addFlag_(e, 'Fix', 'quarter', `Length ${lengthLabel_(e.start, e.end)} (${round2_(e.hours)} hrs) is not in 15-minute steps`);
    }

    if (e.hours > settings.LONG_ENTRY_HOURS) addFlag_(e, 'Review', 'long', `Long entry (${round2_(e.hours)} hrs)`);
    if (e.dayNum >= 6) addFlag_(e, 'Review', 'weekend', 'Weekend entry');
    if (!e.billable && clientRow && clientRow.billing === 'Hourly') addFlag_(e, 'Review', 'nonbillable', 'Marked non-billable');

    e.severity = e.flags.some(f => f.sev === 'Fix') ? 'Fix' : (e.flags.length ? 'Review' : '');
  });
  return entries;
}

function fingerprint_(e) {
  return [e.start.getTime(), e.end ? e.end.getTime() : '', e.description, e.projectId, e.billable, e.userId].join('|');
}

function diffSnapshot_(previous, monthEntries) {
  const result = { firstPull: !previous, newCount: 0, changedCount: 0, deletedCount: 0 };
  const seen = {};
  monthEntries.forEach(e => {
    seen[e.id] = true;
    e.sinceLastPull = '';
    if (!previous) return;
    if (!(e.id in previous)) { e.sinceLastPull = 'New'; result.newCount++; }
    else if (previous[e.id] !== fingerprint_(e)) { e.sinceLastPull = 'Changed'; result.changedCount++; }
  });
  if (previous) Object.keys(previous).forEach(id => { if (!seen[id]) result.deletedCount++; });
  return result;
}

function fiscalInfo_(year, month, settings) {
  const fsm = settings.FISCAL_YEAR_START_MONTH;
  const key = (y, m) => y + '-' + pad2_(m);
  const fyStartYear = month >= fsm ? year : year - 1;
  const prev = month === 1 ? { year: year - 1, month: 12 } : { year: year, month: month - 1 };
  const next = month === 12 ? { year: year + 1, month: 1 } : { year: year, month: month + 1 };
  const fyLabel = fsm === 1 ? String(fyStartYear) : pad2_(fyStartYear % 100) + '-' + pad2_((fyStartYear + 1) % 100);
  return {
    year: year, month: month, prev: prev, next: next, fyStart: { year: fyStartYear, month: fsm },
    monthKey: key(year, month), prevKey: key(prev.year, prev.month), fyStartKey: key(fyStartYear, fsm),
    monthsElapsed: ((month - fsm + 12) % 12) + 1,
    fyLabel: fyLabel,
    label: MONTH_NAMES[month - 1] + ' ' + year,
    tabName: MONTH_NAMES[month - 1] + ' ' + fyLabel,
  };
}

function summarizeClients_(entries, ctx) {
  const s = ctx.settings;
  const fi = ctx.fi;
  const clients = ctx.clients;
  const groups = {};
  const group = (key, clockifyName, row) => {
    if (!groups[key]) groups[key] = { row: row, clockifyClient: clockifyName, month: 0, prev: 0, fytd: 0, count: 0, fix: 0, review: 0, changed: 0 };
    return groups[key];
  };
  clients.rows.forEach(r => {
    if (r.active && r.billing !== 'Ignore' && r.billing !== 'Other') group('c:' + norm_(r.customer), r.clockifyClient, r);
  });
  entries.forEach(e => {
    if (!e.clientName) return;
    const row = clients.byClockify[norm_(e.clientName)] || null;
    if (row && row.billing === 'Ignore') return;
    const g = row ? group('c:' + norm_(row.customer), row.clockifyClient || e.clientName, row)
      : group('u:' + norm_(e.clientName), e.clientName, null);
    // Only Hourly amounts depend on hours; a Flat fee must still be invoiced if its time is non-billable.
    const hours = s.BILLABLE_ONLY && !e.billable && row && row.billing === 'Hourly' ? 0 : e.hours;
    if (e.monthKey === fi.monthKey) {
      g.month += hours;
      g.count++;
      if (e.severity === 'Fix') g.fix++;
      else if (e.severity === 'Review') g.review++;
      if (e.sinceLastPull) g.changed++;
    }
    if (e.monthKey === fi.prevKey) g.prev += hours;
    if (e.monthKey >= fi.fyStartKey && e.monthKey <= fi.monthKey) g.fytd += hours;
  });

  const rows = Object.keys(groups).map(k => {
    const g = groups[k];
    const row = g.row;
    const notes = [];
    const attention = t => notes.push({ text: t, attention: true });
    const info = t => notes.push({ text: t, attention: false });
    const billing = row ? row.billing : '';
    const expected = row ? row.expected : null;

    if (!row) attention('Not on the Clients tab (add it, or fill in its Clockify client)');
    else if (!row.active) attention('Marked inactive on the Clients tab but has hours');
    if (billing === 'Track only') info('Track only, not billed');
    if (billing === 'Flat') info('Flat fee, hours for reference');
    if (billing === 'Other') info('Billing type Other: bill manually');

    const diff = expected != null ? g.month - expected : null;
    const diffPct = expected ? diff / expected : null;
    const fytdExpected = expected != null ? expected * fi.monthsElapsed : null;
    const pace = fytdExpected ? g.fytd / fytdExpected : null;

    if (billing === 'Hourly' && expected == null && g.month > 0) attention('No expected hours on the Clients tab');
    if ((billing === 'Hourly' || billing === 'Flat') && expected > 0 && g.month === 0) attention('Expected hours but none logged');
    if (diffPct != null && g.month > 0 && Math.abs(diffPct) >= s.MONTH_VARIANCE_NOTE) {
      attention(`This month ${fmtPct_(diffPct, true)} vs expected`);
    }
    if (pace != null && (pace < s.FYTD_PACE_LOW || pace > s.FYTD_PACE_HIGH)) {
      attention(`Year to date at ${fmtPct_(pace)} of expected`);
    }
    if (g.fix) attention(`${g.fix} ${g.fix === 1 ? 'entry' : 'entries'} to fix`);
    if (row) {
      const st = row.contractStatus.toLowerCase();
      if (st && st !== 'active' && st !== 'not needed') info(`Contract: ${row.contractStatus}`);
      else if (st !== 'not needed' && row.contractEnd && row.contractEnd.date < ctx.monthStart) info(`Contract expired ${row.contractEnd.label}`);
    }

    return {
      customer: row ? row.customer : '', clockifyClient: g.clockifyClient || '', billing: billing,
      month: g.month, expected: expected, diff: diff, prev: g.prev, fytd: g.fytd,
      fytdExpected: fytdExpected, pace: pace, count: g.count, fix: g.fix, review: g.review,
      changed: g.changed, notes: notes, needsCheck: notes.some(n => n.attention),
    };
  });
  rows.sort((a, b) => (Number(b.needsCheck) - Number(a.needsCheck)) ||
    String(a.customer || a.clockifyClient).localeCompare(String(b.customer || b.clockifyClient)));
  return rows;
}

function greeting_(hour) { return hour < 12 ? 'Good morning' : 'Good afternoon'; }

function invoiceEmail_(greeting, monthLabel, signature) {
  const line = `Please find the attached invoice for ${monthLabel}. Let us know if there are any questions!`;
  return {
    text: `${greeting},\n\n${line}\n\nThank you for your business,\n` + (signature.text ? `\n${signature.text}` : ''),
    html: `<p>${esc_(greeting)},</p><p>${esc_(line)}</p><p>Thank you for your business,</p>` +
      (signature.html ? `<div>${signature.html}</div>` : ''),
  };
}

function kickbackEmail_(firstName, monthLabel, rows, signature) {
  const head = ['Date', 'Client', 'Time', 'Hours', 'Description', 'What to fix'];
  const intro = `These Clockify entries from ${monthLabel} need an update before I can bill them:`;
  const ask = 'Please update them in Clockify and let me know when you are done.';
  return {
    text: `Hi ${firstName},\n\n${intro}\n\n` + rows.map(r => '- ' + r.join(' | ')).join('\n') +
      `\n\n${ask}\n\nThanks,\n` + (signature.text ? `\n${signature.text}` : ''),
    html: `<p>Hi ${esc_(firstName)},</p><p>${esc_(intro)}</p>` +
      '<table border="1" cellpadding="6" style="border-collapse:collapse;font-size:13px">' +
      '<tr>' + head.map(h => `<th align="left">${h}</th>`).join('') + '</tr>' +
      rows.map(r => '<tr>' + r.map(x => `<td>${esc_(x)}</td>`).join('') + '</tr>').join('') + '</table>' +
      `<p>${esc_(ask)}</p><p>Thanks,</p>` +
      (signature.html ? `<div>${signature.html}</div>` : ''),
  };
}

function htmlToText_(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n').trim();
}

function askMonth_(ui, tz, title) {
  const now = new Date();
  const y = Number(Utilities.formatDate(now, tz, 'yyyy'));
  const m = Number(Utilities.formatDate(now, tz, 'M'));
  const def = (m === 1 ? y - 1 : y) + '-' + pad2_(m === 1 ? 12 : m - 1);
  const resp = ui.prompt(title, `Which month? Type it as YYYY-MM, or leave blank for ${def}.`, ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return null;
  const txt = resp.getResponseText().trim() || def;
  const match = txt.match(/^(\d{4})-(\d{1,2})$/);
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) {
    ui.alert(`"${txt}" isn't a month in YYYY-MM form, like ${def}.`);
    return null;
  }
  return { year: Number(match[1]), month: Number(match[2]) };
}

function isoNoMs_(d) { return d.toISOString().replace(/\.\d{3}Z$/, 'Z'); }

function esc_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Keeps text like "=..." or "- Onsite" from being read as a formula.
function asText_(s) {
  s = String(s == null ? '' : s);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function getOrCreateSheet_(ss, name) {
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function readClients_(ss, tz) {
  const sheet = ss.getSheetByName(CLIENTS_TAB);
  if (!sheet) throw new Error(`No "${CLIENTS_TAB}" tab found. See SETUP.md for how to add it.`);
  const values = sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 1), Math.max(sheet.getLastColumn(), 1)).getValues();
  const out = buildClients_(values[0], values.slice(1), d => Utilities.formatDate(d, tz, 'M/d/yyyy'));
  out.sheetName = sheet.getName();
  return out;
}

function notMonthLayoutText_(name) {
  return `"${name}" already exists, but its columns aren't the ones this script uses (it may have been made by hand). ` +
    `Rename it (for example "${name} old") and run this again; the script will create a new "${name}" tab.`;
}

function findMonthTab_(ss, fi) {
  const sheets = ss.getSheets();
  const exact = sheets.filter(s => norm_(s.getName()) === norm_(fi.tabName));
  if (exact.length) return exact[0];
  const month = MONTH_NAMES[fi.month - 1].toLowerCase();
  const loose = sheets.filter(s => {
    const n = norm_(s.getName());
    return n.indexOf(month) === 0 && n.indexOf(fi.fyLabel) >= 0 && n.indexOf('draft') < 0 && n.indexOf('old') < 0;
  });
  return loose.length === 1 ? loose[0] : null;
}

function isMonthLayout_(sheet) {
  if (sheet.getLastColumn() < MONTH_HEADERS.length) return false;
  const head = sheet.getRange(1, 1, 1, MONTH_HEADERS.length).getDisplayValues()[0].map(norm_);
  return MONTH_HEADERS.every((h, i) => head[i] === norm_(h));
}

// Rewriting a month tab clears A to K on every row and re-sorts them, so other content would be lost or misaligned.
function monthTabStray_(sheet) {
  const width = MONTH_HEADERS.length;
  const last = sheet.getLastRow();
  if (last < 2) return '';
  const values = sheet.getRange(2, 1, last - 1, Math.max(sheet.getLastColumn(), width)).getDisplayValues();
  let afterTotal = false;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    const filled = v.some(x => str_(x));
    const where = v.slice(width).some(x => str_(x)) ? `right of the "${MONTH_HEADERS[width - 1]}" column`
      : afterTotal && filled ? 'below the Total row'
        : !str_(v[0]) && filled ? 'in a row with no Customer' : '';
    if (where) {
      return `"${sheet.getName()}" has something in row ${i + 2}, ${where}. Updating this tab rewrites and re-sorts ` +
        'its rows, so that would be lost or end up next to the wrong customer. Move it to another tab, then run this again.';
    }
    if (str_(v[0]).toLowerCase() === 'total') afterTotal = true;
  }
  return '';
}

function readMonthRows_(sheet) {
  const last = sheet.getLastRow();
  if (last < 2) return [];
  const c = colIndex_(MONTH_HEADERS);
  const range = sheet.getRange(2, 1, last - 1, MONTH_HEADERS.length);
  const values = range.getValues();
  const shown = range.getDisplayValues();
  const formulas = range.getFormulas();
  const out = [];
  for (let i = 0; i < values.length; i++) {
    const customer = str_(values[i][c['Customer']]);
    if (customer.toLowerCase() === 'total') break;
    if (!customer) continue;
    const hours = values[i][c['Hours this month']];
    const typed = {};
    Object.keys(MONTH_LOOKUP_COLS).forEach(k => {
      const col = c[MONTH_LOOKUP_COLS[k]];
      const v = values[i][col];
      if (!formulas[i][col] && v !== '' && v != null) typed[k] = v;
    });
    out.push({
      typed: typed,
      row: i + 2, customer: customer,
      hours: typeof hours === 'number' ? hours : str_(hours),
      invoice: str_(shown[i][c['Invoice this month?']]),
      batch: str_(shown[i][c['Batch #']]),
      invoiceNo: str_(shown[i][c['Invoice #']]),
      emailed: str_(shown[i][c['Email drafted']]),
      note: str_(values[i][c['Note']]),
    });
  }
  return out;
}

function writeMonthHeader_(sheet) {
  sheet.getRange(1, 1, sheet.getMaxRows(), MONTH_HEADERS.length).setFontFamily('Arial').setFontSize(10);
  sheet.getRange(1, 1, 1, MONTH_HEADERS.length).setValues([MONTH_HEADERS])
    .setFontWeight('bold').setBackground(COLOR_HEADER).setWrap(true).setVerticalAlignment('middle');
  sheet.setRowHeight(1, 36);
  sheet.setFrozenRows(1);
  MONTH_WIDTHS.forEach((w, i) => sheet.setColumnWidth(i + 1, w));
}

function writeMonthBlock_(sheet, rows, clientsTabName) {
  const width = MONTH_HEADERS.length;
  const needed = rows.length + 3;
  if (sheet.getMaxRows() < needed) sheet.insertRowsAfter(sheet.getMaxRows(), needed - sheet.getMaxRows());
  const old = sheet.getRange(2, 1, sheet.getMaxRows() - 1, width);
  old.clearContent().clearFormat().clearDataValidations();
  old.setFontFamily('Arial').setFontSize(10);
  const n = rows.length;
  if (n) {
    const c = colIndex_(MONTH_HEADERS);
    sheet.getRange(2, c['Batch #'] + 1, n, 3).setNumberFormat('@');
    const values = rows.map((x, i) => monthRowValues_(x, 2 + i, clientsTabName));
    const body = sheet.getRange(2, 1, n, width);
    body.setValues(values).setVerticalAlignment('top')
      .setBorder(null, null, true, null, null, true, COLOR_RULE, SpreadsheetApp.BorderStyle.SOLID);
    sheet.getRange(2, c['Hours this month'] + 1, n, 1).setNumberFormat('0.00');
    sheet.getRange(2, c['Rate'] + 1, n, 2).setNumberFormat('"$"#,##0.00').setFontColor(COLOR_MUTED);
    sheet.getRange(2, c['Billing ID'] + 1, n, 2).setFontColor(COLOR_MUTED);
    sheet.getRange(2, c['Note'] + 1, n, 1).setWrap(true);
    const clientsSheet = sheet.getParent().getSheetByName(clientsTabName);
    if (clientsSheet) {
      sheet.getRange(2, 1, n, 1).setDataValidation(SpreadsheetApp.newDataValidation()
        .requireValueInRange(clientsSheet.getRange('A2:A'), true).setAllowInvalid(true).build());
    }
    sheet.getRange(2, c['Invoice this month?'] + 1, n, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(['Yes', 'No'], true).setAllowInvalid(false).build());
  }
  const totalRow = n + 3;
  sheet.getRange(totalRow, 1).setValue('Total');
  sheet.getRange(totalRow, 4).setFormula('=SUM(D$2:INDEX(D:D,ROW()-1))').setNumberFormat('0.00');
  sheet.getRange(totalRow, 6).setFormula('=SUM(F$2:INDEX(F:F,ROW()-1))').setNumberFormat('"$"#,##0.00');
  sheet.getRange(totalRow, 1, 1, width).setFontWeight('bold')
    .setBorder(true, null, null, null, null, null, '#000000', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  sheet.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND($A2<>"",$A2<>"Total",$C2="")')
      .setFontColor(COLOR_RED).setBackground(COLOR_FIX)
      .setRanges([sheet.getRange('A2:A500')]).build(),
  ]);
}

function readSnapshot_(ss, monthKey) {
  const sheet = ss.getSheetByName(TABS.SNAPSHOT);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const out = {};
  let any = false;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues().forEach(v => {
    if (String(v[0]) === monthKey) { out[String(v[1])] = String(v[2]); any = true; }
  });
  return any ? out : null;
}

function writeSnapshot_(ss, monthKey, monthEntries) {
  let sheet = ss.getSheetByName(TABS.SNAPSHOT);
  if (!sheet) {
    sheet = ss.insertSheet(TABS.SNAPSHOT);
    sheet.hideSheet();
  }
  const kept = sheet.getLastRow() >= 2
    ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues().filter(v => String(v[0]) !== monthKey)
    : [];
  const rows = kept.concat(monthEntries.map(e => [monthKey, e.id, fingerprint_(e)]));
  sheet.clearContents();
  sheet.getRange(1, 1, 1, 3).setValues([['Month', 'Entry ID', 'Fingerprint']]);
  sheet.getRange(1, 1, Math.max(rows.length + 1, 1), 3).setNumberFormat('@');
  if (rows.length) sheet.getRange(2, 1, rows.length, 3).setValues(rows);
}

function readStatuses_(sheet, headers, keyOf) {
  const out = {};
  if (!sheet || sheet.getLastRow() <= HEADER_ROW) return out;
  const c = colIndex_(headers);
  sheet.getRange(HEADER_ROW + 1, 1, sheet.getLastRow() - HEADER_ROW, headers.length).getValues().forEach(v => {
    const key = keyOf(v, c);
    if (key && (v[c['Status']] || v[c['Your note']])) out[key] = [v[c['Status']], v[c['Your note']]];
  });
  return out;
}

function resetTab_(sheet) {
  sheet.clear();
  sheet.clearConditionalFormatRules();
  if (sheet.getFilter()) sheet.getFilter().remove();
  const maxCols = sheet.getMaxColumns();
  sheet.showColumns(1, maxCols);
  sheet.getRange(1, 1, sheet.getMaxRows(), maxCols).clearDataValidations();
}

function writeTitle_(sheet, title, subtitle) {
  sheet.getRange(1, 1).setValue(title).setFontSize(14).setFontWeight('bold');
  sheet.getRange(2, 1).setValue(asText_(subtitle)).setFontColor(COLOR_MUTED);
}

function writeSummaryTab_(ss, fi, rows, subtitle, keepStatuses) {
  const sheet = getOrCreateSheet_(ss, TABS.SUMMARY);
  const keyOf = (v, c) => String(v[c['Customer']]) + '|' + String(v[c['Clockify client']]);
  const old = keepStatuses ? readStatuses_(sheet, SUMMARY_HEADERS, keyOf) : {};
  resetTab_(sheet);
  writeTitle_(sheet, `${fi.label} audit: clients`, subtitle);
  const blank = v => (v == null ? '' : v);
  const values = rows.map(r => {
    const kept = old[r.customer + '|' + r.clockifyClient] || ['', ''];
    return [
      asText_(r.customer), asText_(r.clockifyClient), r.billing || '(not on Clients tab)',
      round2_(r.month), blank(r.expected), r.diff == null ? '' : round2_(r.diff),
      round2_(r.prev), round2_(r.fytd), r.fytdExpected == null ? '' : round2_(r.fytdExpected),
      r.pace == null ? '' : r.pace, r.count, r.fix, r.review, r.changed,
      asText_(r.notes.map(n => n.text).join('; ')), r.needsCheck ? 'Check' : '', kept[0], kept[1],
    ];
  });
  const head = sheet.getRange(HEADER_ROW, 1, 1, SUMMARY_HEADERS.length);
  head.setValues([SUMMARY_HEADERS]).setFontWeight('bold').setBackground(COLOR_HEADER).setWrap(true);
  sheet.setFrozenRows(HEADER_ROW);
  if (values.length) {
    const body = sheet.getRange(HEADER_ROW + 1, 1, values.length, SUMMARY_HEADERS.length);
    body.setValues(values).setVerticalAlignment('top');
    const c = colIndex_(SUMMARY_HEADERS);
    const col = name => sheet.getRange(HEADER_ROW + 1, c[name] + 1, values.length, 1);
    ['Hours this month', 'Expected', 'Last month', 'Year to date', 'YTD expected'].forEach(n => col(n).setNumberFormat('0.00'));
    col('Difference').setNumberFormat('+0.00;-0.00;0.00');
    col('YTD pace').setNumberFormat('0%');
    col('Notes').setWrap(true);
    col('Status').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CLIENT_STATUSES, true).setAllowInvalid(true).build());
    body.setBackgrounds(rows.map(r => SUMMARY_HEADERS.map(() => (r.needsCheck ? COLOR_REVIEW : null))));
    sheet.getRange(HEADER_ROW, 1, values.length + 1, SUMMARY_HEADERS.length).createFilter();
  }
  const widths = [230, 170, 90, 80, 75, 80, 75, 80, 80, 70, 60, 55, 65, 75, 320, 60, 90, 220];
  widths.forEach((w, i) => sheet.setColumnWidth(i + 1, w));
}

function writeEntriesTab_(ss, fi, monthEntries, subtitle, keepStatuses) {
  const sheet = getOrCreateSheet_(ss, TABS.ENTRIES);
  const old = keepStatuses ? readStatuses_(sheet, ENTRY_HEADERS, (v, c) => String(v[c['Entry ID']])) : {};
  resetTab_(sheet);
  writeTitle_(sheet, `${fi.label} audit: time entries`, subtitle);
  const sorted = sortEntriesByDate_(monthEntries);
  const values = sorted.map(e => {
    const kept = old[e.id] || ['', ''];
    return [
      e.severity, asText_(e.flags.map(f => f.text).join('; ')), e.dateSerial, e.dayLabel,
      asText_(e.clientName || '(no client)'), asText_(e.userName), e.startLabel, e.endLabel,
      round2_(e.hours), asText_(e.description), e.sinceLastPull || '', kept[0], kept[1], e.id, e.userEmail,
    ];
  });
  const head = sheet.getRange(HEADER_ROW, 1, 1, ENTRY_HEADERS.length);
  head.setValues([ENTRY_HEADERS]).setFontWeight('bold').setBackground(COLOR_HEADER);
  sheet.setFrozenRows(HEADER_ROW);
  const c = colIndex_(ENTRY_HEADERS);
  if (values.length) {
    const col = name => sheet.getRange(HEADER_ROW + 1, c[name] + 1, values.length, 1);
    ['Start', 'End', 'Entry ID'].forEach(n => col(n).setNumberFormat('@'));
    col('Date').setNumberFormat('M/d/yyyy');
    const body = sheet.getRange(HEADER_ROW + 1, 1, values.length, ENTRY_HEADERS.length);
    body.setValues(values).setVerticalAlignment('top');
    col('Hours').setNumberFormat('0.00');
    col('Issues').setWrap(true);
    col('Description').setWrap(true);
    col('Status').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(ENTRY_STATUSES, true).setAllowInvalid(true).build());
    body.setBackgrounds(sorted.map(e => {
      const color = e.severity === 'Fix' ? COLOR_FIX : (e.severity === 'Review' ? COLOR_REVIEW : null);
      return ENTRY_HEADERS.map(() => color);
    }));
    sheet.getRange(HEADER_ROW, 1, values.length + 1, ENTRY_HEADERS.length).createFilter();
  }
  const widths = [65, 220, 85, 45, 160, 130, 80, 80, 55, 420, 75, 85, 200, 80, 80];
  widths.forEach((w, i) => sheet.setColumnWidth(i + 1, w));
  sheet.hideColumns(c['Entry ID'] + 1, 2);
}
