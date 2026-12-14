// Tests for the pure logic in apps-script/BillingAudit.gs, using a made-up Clockify "Detailed" CSV export
// (dev/fixtures/clockify-sample-october-2026.csv). All customers, users, and descriptions are fictional.
// Run with npm test. ROWS (the CSV rows) is defined by the runner.
(function () {
  const OFFSET_HOURS = 4; // The sample export is in Eastern Daylight Time (UTC-4)
  const out = [];
  let passed = 0, failed = 0;
  const log = s => out.push(s);
  const check = (name, cond, detail) => {
    if (cond) passed++; else failed++;
    log((cond ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  ::  ' + detail : ''));
  };
  const pad = n => (n < 10 ? '0' : '') + n;
  const sameList = (a, b) => JSON.stringify(a.slice().sort()) === JSON.stringify(b.slice().sort());

  function parseUS(d, t) {
    const dp = d.split('/').map(Number);
    const tp = t.slice(0, 8).split(':').map(Number);
    let hh = tp[0];
    const pm = /PM$/.test(t);
    if (pm && hh < 12) hh += 12;
    if (!pm && hh === 12) hh = 0;
    return new Date(Date.UTC(dp[2], dp[0] - 1, dp[1], hh + OFFSET_HOURS, tp[1], tp[2]));
  }

  // Stand-in for Utilities.formatDate in the sheet's time zone
  function fmt(d, p) {
    const x = new Date(d.getTime() - OFFSET_HOURS * 3600000);
    const Y = x.getUTCFullYear(), M = x.getUTCMonth() + 1, D = x.getUTCDate();
    const h24 = x.getUTCHours(), mi = x.getUTCMinutes(), se = x.getUTCSeconds();
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12, ap = h24 < 12 ? 'AM' : 'PM';
    switch (p) {
      case 'yyyy-MM-dd': return `${Y}-${pad(M)}-${pad(D)}`;
      case 'M/d/yyyy': return `${M}/${D}/${Y}`;
      case 'EEE': return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][x.getUTCDay()];
      case 'u': return String(((x.getUTCDay() + 6) % 7) + 1);
      case 'h:mm a': return `${h12}:${pad(mi)} ${ap}`;
      case 'h:mm:ss a': return `${h12}:${pad(mi)}:${pad(se)} ${ap}`;
      default: throw new Error('fmt pattern not handled in test: ' + p);
    }
  }
  const d = (y, m, day) => new Date(Date.UTC(y, m - 1, day, OFFSET_HOURS));
  const fmtDate = dt => fmt(dt, 'M/d/yyyy');

  // A made-up Clients tab covering every billing type, plus an inactive and an internal client
  const HEADER = ['Customer', 'Active', 'Clockify client', 'Other names', 'Billing ID', 'Remit #', 'Billing type',
    'Hourly rate', 'Flat monthly amount', 'Expected hrs/month', 'Contract end', 'Contract status',
    'Contract terms', 'Contact', 'Email', 'Notes'];
  const C = (customer, active, clockify, aliases, id, remit, type, rate, flat, expected, end, status, email) =>
    [customer, active, clockify, aliases, id, remit, type, rate, flat, expected, end, status, '', '', email, ''];
  const CLIENT_ROWS = [
    C('Maple Grove School District', 'Yes', 'Maple Grove', 'MGSD', '1001', '', 'Hourly', 65, '', 20, d(2026, 6, 30), '', 'a@maplegrove.example.org'),
    C('Brookside Charter', 'Yes', '', '', '1002', '', 'Hourly', 85, '', 3, d(2026, 6, 30), '', 'b@brookside.example.org; c@brookside.example.org'),
    C('Cedar Hill School', 'Yes', 'Cedar Hill', 'CHS', '1003', '', 'Hourly', 65, '', 8, d(2026, 6, 30), '', 'e@cedarhill.example.org'),
    C('Riverside Academy', 'Yes', 'Riverside', 'RVA', '1004', '', 'Flat', '', 6000, 160, d(2027, 6, 30), 'Active', 'g@riverside.example.org'),
    C('Town of Hillcrest', 'Yes', 'Hillcrest', '', '1005', '', 'Hourly', 95, '', 8, d(2026, 6, 30), '', ''),
    C('Oakdale', 'Yes', 'Oakdale', '', '1006', '', 'Hourly', 85, '', 8, '', 'Not on file', 'o@oakdale.example.gov'),
    C('Town of Pine Ridge', 'Yes', 'Pine Ridge', '', '1007', '', 'Hourly', 85, '', 12, d(2023, 6, 30), 'Month to month', ''),
    C('Senior Services Agency', 'Yes', 'SSA', '', '1008', '', 'Hourly', 85, '', '', d(2022, 6, 30), 'Expired', 'x@ssa.example.org'),
    C('Regional Planning Council', 'Yes', 'RPC', '', '1009', '', 'Track only', 85, '', '', '', 'Not needed', ''),
    C('Lakeview Economic Development', 'Yes', '', '', '1010', '1', 'Hourly', 85, '', '', '', '', ''),
    C('Town of Lakeview', 'Yes', '', '', '1010', '4', 'Hourly', 85, '', '', '', '', ''),
    C('Partner Vendor', 'Yes', '', '', '1011', '', 'Other', '', '', '', '', '', ''),
    C('Former Customer', 'No', '', '', '', '', 'Hourly', 65, '', '', d(2021, 7, 1), '', ''),
    C('Internal', 'Yes', 'Internal', '', '', '', 'Ignore', '', '', '', '', '', ''),
  ];
  const clients = buildClients_(HEADER, CLIENT_ROWS, fmtDate);

  const entries = ROWS.map((r, i) => ({
    id: 'r' + (i + 2),
    userId: r.Email, userName: r.User, userEmail: r.Email,
    projectId: r.Project, projectName: r.Project, clientName: r.Client,
    description: r.Description, billable: r.Billable === 'Yes',
    start: parseUS(r['Start Date'], r['Start Time']),
    end: parseUS(r['End Date'], r['End Time']),
    created: r['Date of creation'],
  }));
  localize_(entries, fmt);
  auditEntries_(entries, clients, SETTINGS);
  const JULY = Object.assign({}, SETTINGS, { FISCAL_YEAR_START_MONTH: 7 });
  const fi = fiscalInfo_(2026, 10, JULY);
  const withCode = code => entries.filter(e => e.flags.some(f => f.code === code)).map(e => e.description);

  log('--- Clients tab');
  check('14 client rows read', clients.rows.length === 14, String(clients.rows.length));
  check('Clockify name maps to customer', clients.byClockify['riverside'].customer === 'Riverside Academy');
  check('customer with no Clockify name maps by its own name', clients.byClockify['brookside charter'].customer === 'Brookside Charter');
  check('two emails split', sameList(clients.byCustomer['brookside charter'].emails, ['b@brookside.example.org', 'c@brookside.example.org']));
  check('inactive read', clients.byCustomer['former customer'].active === false && clients.byCustomer['oakdale'].active === true);
  check('contract end label', clients.byCustomer['town of pine ridge'].contractEnd.label === '6/30/2023');
  const reversedHeader = HEADER.slice().reverse();
  const reversedRows = CLIENT_ROWS.map(r => r.slice().reverse());
  const clients2 = buildClients_(reversedHeader, reversedRows, fmtDate);
  check('columns found by header name in any order', JSON.stringify(clients2.byCustomer['riverside academy']) === JSON.stringify(clients.byCustomer['riverside academy']));
  let threw = false;
  try { buildClients_(['Name', 'Rate'], [], fmtDate); } catch { threw = true; }
  check('missing Customer header is reported', threw);
  const cased = buildClients_(['Customer', 'Billing type'], [['A', 'Track Only'], ['B', 'flat'], ['C', 'ignore'], ['D', 'HOURLY']], fmtDate)
    .rows.map(r => r.billing).join(',');
  check('billing type matches whatever the capital letters', cased === 'Track only,Flat,Ignore,Hourly', cased);
  log('--- Month tab formulas');
  const f = monthRowFormulas_(5, 'Clients (draft)');
  check('lookups use the Clients tab and header names', f.id.indexOf("INDEX('Clients (draft)'!$A:$AZ,MATCH($A5,'Clients (draft)'!$A:$A,0),MATCH(\"Billing ID\",'Clients (draft)'!$1:$1,0))") >= 0 &&
    f.rate.indexOf('"Flat monthly amount"') >= 0 && f.rate.indexOf('"Hourly rate"') >= 0, f.id);
  check('Billing ID shows remit, defaulting to 0', f.id.indexOf('&" / Remit "&IF(') >= 0 && f.id.indexOf('MATCH("Remit #"') >= 0 &&
    f.id.indexOf('&""="","0",') >= 0, f.id);

  log('--- Month tab rows (only customers with hours, A to Z)');
  const A = (name, billing, hours) => ({ name: name, billing: billing, hours: hours });
  const audit = {};
  [A('Oakdale', 'Hourly', 13.5), A('Maple Grove School District', 'Hourly', 18), A('Riverside Academy', 'Flat', 201.42),
    A('Regional Planning Council', 'Track only', 2.25), A('Brookside Charter', 'Hourly', 0)]
    .forEach(a => { audit[norm_(a.name)] = a; });
  const p1 = planMonthRows_([], audit, {});
  check('new tab lists only customers with hours, A to Z', JSON.stringify(p1.rows.map(r => r.customer)) === JSON.stringify(
    ['Maple Grove School District', 'Oakdale', 'Regional Planning Council', 'Riverside Academy']),
    JSON.stringify(p1.rows.map(r => r.customer)));
  const r1 = {};
  p1.rows.forEach(r => { r1[r.customer] = r; });
  check('hourly and flat get hours and Yes; track only gets hours and No',
    r1['Oakdale'].hours === 13.5 && r1['Oakdale'].invoice === 'Yes' &&
    r1['Regional Planning Council'].hours === 2.25 && r1['Regional Planning Council'].invoice === 'No' &&
    r1['Riverside Academy'].hours === 201.42 && r1['Riverside Academy'].invoice === 'Yes', JSON.stringify(r1['Riverside Academy']));
  check('script remembers the hours it wrote', p1.written[norm_('Oakdale')] === 13.5 && p1.written[norm_('Riverside Academy')] === 201.42);
  const blankRow = (customer, hours, extra) => Object.assign({ customer: customer, hours: hours, invoice: '', batch: '', invoiceNo: '', emailed: '', note: '' }, extra || {});
  const current = [
    blankRow('Maple Grove School District', 18, { invoice: 'Yes', invoiceNo: 'INV-1001' }),
    blankRow('Oakdale', 13.5, { invoice: 'Yes' }),
    blankRow('Partner Vendor', '', { invoice: 'Yes', note: 'Q1 commission' }),
    blankRow('Cedar Hill School', 16.5, { invoice: 'Yes', batch: '10001' }),
  ];
  const audit2 = {};
  [A('Maple Grove School District', 'Hourly', 19), A('Oakdale', 'Hourly', 0), A('Cedar Hill School', 'Hourly', 0)]
    .forEach(a => { audit2[norm_(a.name)] = a; });
  const written2 = {};
  written2[norm_('Maple Grove School District')] = 18; written2[norm_('Oakdale')] = 13.5; written2[norm_('Cedar Hill School')] = 16.5;
  const p2 = planMonthRows_(current, audit2, written2);
  const names2 = p2.rows.map(r => r.customer);
  const maple2 = p2.rows.filter(r => r.customer === 'Maple Grove School District')[0];
  check('hours update keeps your invoice #', maple2.hours === 19 && maple2.invoiceNo === 'INV-1001' && p2.changes.some(c => c.indexOf('hours 18 -> 19') >= 0));
  check('row the script added is removed when its hours go to 0', names2.indexOf('Oakdale') < 0 && p2.changes.some(c => c.indexOf('Oakdale: removed') === 0));
  check('row with a batch # is kept even with 0 hours', names2.indexOf('Cedar Hill School') >= 0 && p2.changes.some(c => c.indexOf('kept because') >= 0));
  check('rows you added by hand are kept as is', names2.indexOf('Partner Vendor') >= 0 && p2.rows.filter(r => r.customer === 'Partner Vendor')[0].note === 'Q1 commission');
  check('still A to Z', JSON.stringify(names2) === JSON.stringify(sortMonthRows_(p2.rows).map(r => r.customer)));
  const goneWritten = {};
  goneWritten[norm_('Former Customer')] = 2;
  const pGone = planMonthRows_([blankRow('Former Customer', 2, { invoice: 'Yes' })], {}, goneWritten);
  check('row the script added is removed when its customer drops off the audit', pGone.rows.length === 0 &&
    pGone.changes.some(c => c.indexOf('Former Customer: removed') === 0), JSON.stringify(pGone));
  check('no changes when already up to date', planMonthRows_(p1.rows, audit, p1.written).changes.length === 0,
    JSON.stringify(planMonthRows_(p1.rows, audit, p1.written).changes));
  check('amount formula by billing type', f.amount === '=IF($A5="","",IF($C5="Flat",N($E5),IF($C5="Hourly",N($D5)*N($E5),IF($C5="Track only",0,""))))', f.amount);
  check("apostrophe in tab name is escaped", monthRowFormulas_(2, "Bob's Clients").type.indexOf("'Bob''s Clients'!") >= 0);
  const plainRow = monthRowValues_(blankRow('Oakdale', 13.5, { invoice: 'Yes' }), 4, 'Clients');
  const f4 = monthRowFormulas_(4, 'Clients');
  check('month row uses lookup formulas by default', plainRow[1] === f4.id && plainRow[2] === f4.type && plainRow[4] === f4.rate &&
    plainRow[5] === f4.amount && plainRow[3] === 13.5 && plainRow[6] === 'Yes');
  const otherRow = monthRowValues_(blankRow('Partner Vendor', '', { invoice: 'Yes', typed: { amount: 1234.5, id: '1011-0' } }), 4, 'Clients');
  check('typed Amount is kept when the tab is rewritten', otherRow[5] === 1234.5 && otherRow[4] === f4.rate, JSON.stringify(otherRow.slice(1, 6)));
  check('typed Billing ID stays text', otherRow[1] === "'1011-0");
  const pTyped = planMonthRows_([blankRow('Partner Vendor', '', { invoice: 'Yes', typed: { amount: 1234.5 } })], {}, {});
  check('typed values survive planning the month tab', pTyped.rows[0].typed.amount === 1234.5 && pTyped.changes.length === 0);
  const K = MONTH_HEADERS.length;
  const line = (cells, extra) => cells.concat(Array(K - cells.length).fill('')).concat(extra || []);
  const tabOf = rows => {
    const all = [MONTH_HEADERS.slice()].concat(rows);
    return {
      getName: () => 'November 2026', getLastRow: () => all.length, getLastColumn: () => Math.max(...all.map(r => r.length)),
      getRange: (r, c, nr, nc) => ({ getDisplayValues: () => all.slice(r - 1, r - 1 + nr)
        .map(x => Array.from({ length: nc }, (_, j) => String(x[c - 1 + j] == null ? '' : x[c - 1 + j]))) }),
    };
  };
  const body = [line(['Oakdale', '', 'Hourly', '13.50']), line([]), line(['Total', '', '', '13.50'])];
  check('month tab with nothing extra can be rewritten', monthTabStray_(tabOf(body)) === '');
  const noName = monthTabStray_(tabOf([body[0], line(['', '', '', '', '', '', '', '', '', '', 'batch closed'])].concat(body.slice(2))));
  check('text in a row with no Customer stops the rewrite', noName.indexOf('row 3, in a row with no Customer') >= 0, noName);
  const below = monthTabStray_(tabOf(body.concat([line([]), line(['Paid 12/20'])])));
  check('text below Total stops the rewrite', below.indexOf('row 6, below the Total row') >= 0, below);
  const right = monthTabStray_(tabOf([line(['Oakdale'], ['', 'paid'])].concat(body.slice(1))));
  check('a value right of Note stops the rewrite', right.indexOf('row 2, right of the "Note" column') >= 0, right);

  log('--- Fiscal year');
  check('fiscal info for October 2026', fi.monthKey === '2026-10' && fi.prevKey === '2026-09' &&
    fi.fyStartKey === '2026-07' && fi.monthsElapsed === 4 && fi.tabName === 'October 26-27');
  const jul = fiscalInfo_(2027, 7, JULY), jan = fiscalInfo_(2027, 1, JULY);
  check('fiscal info for July and January', jul.fyLabel === '27-28' && jul.monthsElapsed === 1 && jul.prevKey === '2027-06' &&
    jan.fyLabel === '26-27' && jan.monthsElapsed === 7 && jan.prevKey === '2026-12');
  const cal = fiscalInfo_(2026, 11, { FISCAL_YEAR_START_MONTH: 1 }), calJan = fiscalInfo_(2027, 1, { FISCAL_YEAR_START_MONTH: 1 });
  check('calendar fiscal year uses the plain year', cal.tabName === 'November 2026' && cal.fyStartKey === '2026-01' &&
    cal.monthsElapsed === 11 && calJan.tabName === 'January 2027' && calJan.monthsElapsed === 1 && calJan.prevKey === '2026-12',
    cal.tabName + ', ' + calJan.tabName);

  log('--- Description detail words');
  const dw = (desc, c) => detailWords_(desc, c, clients.byClockify[norm_(c)], SETTINGS);
  check('"RVA - Onsite - ticket backlog" -> 2 words', sameList(dw('RVA - Onsite - ticket backlog', 'Riverside'), ['ticket', 'backlog']));
  check('"RVA |" -> 0 words', dw('RVA |', 'Riverside').length === 0);
  check('"Cedar Hill | On site support" -> 0 words', dw('Cedar Hill | On site support', 'Cedar Hill').length === 0);
  check('en dash "RVA – On site" -> 0 words', dw('RVA – On site', 'Riverside').length === 0);
  check('"SSA - Remote Fax setup" -> fax setup', sameList(dw('SSA - Remote Fax setup', 'SSA'), ['fax', 'setup']));
  check('part of the client name alone -> 0 words', dw('Grove', 'Maple Grove').length === 0);
  check('"techs" is not cut down by alias "chs"', dw('Cedar Hill | trained techs on access points', 'Cedar Hill').indexOf('techs') >= 0);
  check('long first clause is kept', dw('Replaced switch in closet - also updated firmware', 'Oakdale').length >= 5);
  check('"Pine Ridge Fire Department - Onsite" is Review, not Fix', dw('Pine Ridge Fire Department - Onsite', 'Pine Ridge').length === 2);

  log('--- Entry flags on the sample export');
  check('5 vague descriptions flagged Fix', sameList(withCode('vague'),
    ['Maple Grove | On site', 'CHS | On site', 'Cedar Hill | On site support', 'RVA |', 'SSA - Onsite bi-weekly visit']), JSON.stringify(withCode('vague')));
  const quarter = withCode('quarter');
  check('only the 1:25 ticket backlog entry is not in 15-minute steps', sameList(quarter, ['RVA - Onsite - ticket backlog']), JSON.stringify(quarter));
  const backlog = entries.filter(e => e.description === 'RVA - Onsite - ticket backlog' && e.flags.some(x => x.code === 'quarter'))[0];
  check('flag text shows the length', backlog && backlog.flags.some(x => x.text === 'Length 1:25 (1.42 hrs) is not in 15-minute steps'),
    backlog ? JSON.stringify(backlog.flags) : 'not found');
  check('odd start times with whole-quarter lengths pass (8:10-12:10, 10:25-11:25)', quarter.every(x =>
    x.indexOf('Install printer and docking') < 0 && x.indexOf('Hillcrest - Onsite - set up copier') < 0));
  check('4 entries in 2 overlapping pairs', sameList(withCode('overlap'), [
    'RVA - Onsite - Reconnect projectors to wifi',
    'SSA - Install printer and docking station + Travel',
    'SSA | help set up authenticator',
    'Oakdale | Help clerk with label maker, investigate licensing issue']), JSON.stringify(withCode('overlap')));
  const short = withCode('short');
  check('ticket backlog and Dorm wifi flagged Review', short.filter(x => x.indexOf('ticket backlog') >= 0).length === 2 &&
    short.indexOf('RVA - Onsite - Dorm wifi;') >= 0, JSON.stringify(short));
  check('no weekend, long, running, or no-client flags', withCode('weekend').length + withCode('long').length + withCode('running').length + withCode('noclient').length === 0);

  log('--- Synthetic edge cases');
  const base = { userId: 'x', userName: 'Test', userEmail: 't@x', projectId: 'p', projectName: 'Oakdale 26-27', clientName: 'Oakdale', billable: true };
  const mk = o => Object.assign({}, base, o);
  const syn = [
    mk({ id: 's1', description: 'Oakdale | Replaced firewall and updated rules', start: new Date('2026-10-17T13:00:00Z'), end: new Date('2026-10-17T14:00:00Z') }),
    mk({ id: 's2', description: 'Oakdale | Server migration and testing overnight', start: new Date('2026-10-20T12:00:00Z'), end: new Date('2026-10-20T22:00:00Z') }),
    mk({ id: 's3', description: 'Oakdale | Printer driver install for clerk', start: new Date('2026-10-21T12:00:00Z'), end: null }),
    mk({ id: 's4', description: 'Rebuilt laptop for new hire', clientName: '', projectId: '', start: new Date('2026-10-22T12:00:00Z'), end: new Date('2026-10-22T13:00:00Z') }),
    mk({ id: 's5', description: 'Oakdale | Reset passwords for two users', billable: false, start: new Date('2026-10-23T12:00:07Z'), end: new Date('2026-10-23T12:15:00Z') }),
    mk({ id: 's6', description: 'Oakdale | Set up new copier on the network', start: new Date('2026-10-26T12:07:30Z'), end: new Date('2026-10-26T12:52:30Z') }),
    mk({ id: 's7', description: 'Oakdale | Patched the firewall and rebooted', start: new Date('2026-10-27T12:10:00Z'), end: new Date('2026-10-27T12:30:00Z') }),
  ];
  localize_(syn, fmt);
  auditEntries_(syn, clients, SETTINGS);
  const codes = id => syn.filter(e => e.id === id)[0].flags.map(x => x.code);
  check('Saturday entry flagged weekend', codes('s1').indexOf('weekend') >= 0);
  check('10 hour entry flagged long', codes('s2').indexOf('long') >= 0);
  check('running timer flagged Fix', codes('s3').indexOf('running') >= 0 && syn[2].severity === 'Fix');
  check('no client flagged Fix', codes('s4').indexOf('noclient') >= 0);
  check('non-billable Hourly entry flagged; 14:53 length flagged', codes('s5').indexOf('nonbillable') >= 0 && codes('s5').indexOf('quarter') >= 0 &&
    syn[4].flags.some(x => x.text === 'Length 0:14:53 (0.25 hrs) is not in 15-minute steps'), JSON.stringify(syn[4].flags));
  check('start :07:30 and end :52:30 (45 minutes): not flagged', codes('s6').indexOf('quarter') < 0, JSON.stringify(codes('s6')));
  check(':10 to :30 (20 minutes) flagged', codes('s7').indexOf('quarter') >= 0);
  check('running timer gets no length flag', codes('s3').indexOf('quarter') < 0);
  const internal = entries.filter(e => e.clientName === 'Internal');
  check('Ignore clients are excluded', internal.length === 1 && isIgnored_(internal[0], clients) === true && isIgnored_(syn[0], clients) === false);

  log('--- Audit Entries order');
  const ordered = sortEntriesByDate_(entries);
  check('October entries run oldest to newest', ordered.every((e, i) => i === 0 || ordered[i - 1].start <= e.start) &&
    ordered[0].dateKey === '2026-10-01' && ordered[ordered.length - 1].dateKey === '2026-10-30',
    ordered[0].dateKey + ' ... ' + ordered[ordered.length - 1].dateKey);
  check('sorting leaves the original list alone', entries.length === ordered.length && entries.some((e, i) => e !== ordered[i]));
  const t0 = new Date('2026-10-05T13:00:00Z');
  const tie = sortEntriesByDate_([
    mk({ id: 'b', clientName: 'Oakdale', userName: 'Zoe', start: t0 }),
    mk({ id: 'a', clientName: 'SSA', userName: 'Amy', start: new Date('2026-10-05T14:00:00Z') }),
    mk({ id: 'c', clientName: 'Cedar Hill', userName: 'Amy', start: t0 }),
    mk({ id: 'd', clientName: 'Oakdale', userName: 'Al', start: t0 }),
  ]).map(e => e.id).join('');
  check('same start time: by client, then user', tie === 'cdba', tie);
  check('date column is a real date: 10/15/2026 = 46310, 6/30/2026 = 46203',
    sheetDateSerial_('2026-10-15') === 46310 && sheetDateSerial_('2026-06-30') === 46203 && entries[0].dateSerial === sheetDateSerial_(entries[0].dateKey));

  log('--- Changes since last pull');
  check('first pull reports nothing as new', diffSnapshot_(null, entries).firstPull && entries.every(e => e.sinceLastPull === ''));
  const previous = {};
  entries.forEach(e => {
    const c = e.created.split('/');
    if (`${c[2]}-${c[0]}-${c[1]}` <= '2026-11-05') previous[e.id] = fingerprint_(e);
  });
  previous[entries.filter(e => e.description === 'RVA |')[0].id] = 'older version';
  previous['ghost'] = 'deleted entry';
  const diff = diffSnapshot_(previous, entries);
  check('2 new, 1 changed, 1 deleted vs a pull on 11/6', diff.newCount === 2 && diff.changedCount === 1 && diff.deletedCount === 1, JSON.stringify(diff));

  log('--- Client summary');
  const rows = summarizeClients_(entries, { fi: fi, clients: clients, monthStart: d(2026, 10, 1), settings: SETTINGS });
  const byClient = {};
  rows.forEach(r => { byClient[r.customer || r.clockifyClient] = r; });
  const expectHours = { 'Maple Grove School District': 18, 'Cedar Hill School': 16.5, 'Riverside Academy': 27.42,
    'Regional Planning Council': 2.25, 'Town of Hillcrest': 8, 'Senior Services Agency': 5.5, 'Oakdale': 4, 'Town of Pine Ridge': 6.25 };
  Object.keys(expectHours).forEach(c => {
    check(`hours for ${c} = ${expectHours[c]}`, byClient[c] && round2_(byClient[c].month) === expectHours[c], byClient[c] ? String(round2_(byClient[c].month)) : 'missing');
  });
  const notes = c => byClient[c].notes.map(n => n.text).join('; ');
  check('Cedar Hill notes +106% month', notes('Cedar Hill School').indexOf('This month +106% vs expected') >= 0, notes('Cedar Hill School'));
  check('Riverside is Flat, 160 expected, contract active (no contract note)', byClient['Riverside Academy'].expected === 160 &&
    notes('Riverside Academy').indexOf('Flat fee') >= 0 && notes('Riverside Academy').indexOf('Contract') < 0, notes('Riverside Academy'));
  check('Regional Planning Council track only, no contract note', notes('Regional Planning Council') === 'Track only, not billed', notes('Regional Planning Council'));
  check('Pine Ridge shows month to month, not expired', notes('Town of Pine Ridge').indexOf('Contract: Month to month') >= 0 && notes('Town of Pine Ridge').indexOf('expired') < 0, notes('Town of Pine Ridge'));
  check('Maple Grove contract ending 6/30/2026 shows as expired', notes('Maple Grove School District').indexOf('Contract expired 6/30/2026') >= 0, notes('Maple Grove School District'));
  check('Oakdale contract not on file', notes('Oakdale').indexOf('Contract: Not on file') >= 0);
  check('Senior Services Agency has no expected hours', notes('Senior Services Agency').indexOf('No expected hours on the Clients tab') >= 0);
  check('Brookside expected hours but none logged', notes('Brookside Charter').indexOf('Expected hours but none logged') >= 0);
  check('Partner Vendor (Other), Former Customer (inactive) and Internal not listed', !byClient['Partner Vendor'] && !byClient['Former Customer'] && !byClient['Internal']);
  const unmappedRows = summarizeClients_(entries.concat([Object.assign({}, entries[0], { id: 'u1', clientName: 'New Town', monthKey: '2026-10' })]),
    { fi: fi, clients: clients, monthStart: d(2026, 10, 1), settings: SETTINGS });
  check('Clockify client missing from Clients tab is flagged', unmappedRows.some(r => r.clockifyClient === 'New Town' && r.needsCheck && r.notes[0].text.indexOf('Not on the Clients tab') === 0));

  check('all time counts unless BILLABLE_ONLY is on', SETTINGS.BILLABLE_ONLY === false);
  const nbPair = syn.filter(e => e.id === 's1' || e.id === 's5');
  const oak = extra => summarizeClients_(nbPair, { fi: fi, clients: clients, monthStart: d(2026, 10, 1),
    settings: Object.assign({}, SETTINGS, extra) }).filter(r => r.customer === 'Oakdale')[0];
  check('non-billable time counts by default', round2_(oak({}).month) === round2_(1 + syn[4].hours), String(oak({}).month));
  const billableOnly = oak({ BILLABLE_ONLY: true });
  check('BILLABLE_ONLY leaves non-billable time out of the hours, not the entry count', billableOnly.month === 1 &&
    billableOnly.fytd === 1 && billableOnly.count === 2, JSON.stringify(billableOnly));
  const flatNb = mk({ id: 'f1', clientName: 'Riverside', billable: false, start: new Date('2026-10-14T12:00:00Z'), end: new Date('2026-10-14T14:00:00Z') });
  localize_([flatNb], fmt);
  const flatRow = summarizeClients_([flatNb], { fi: fi, clients: clients, monthStart: d(2026, 10, 1),
    settings: Object.assign({}, SETTINGS, { BILLABLE_ONLY: true }) }).filter(r => r.customer === 'Riverside Academy')[0];
  check('BILLABLE_ONLY still counts all time for Flat customers', flatRow.month === 2, String(flatRow.month));

  log('--- Invoice emails');
  check('morning before noon, afternoon from noon', greeting_(9) === 'Good morning' && greeting_(12) === 'Good afternoon' && greeting_(16) === 'Good afternoon');
  const mail = invoiceEmail_('Good morning', 'October 2026', { html: '<b>Jane Doe</b>', text: 'Jane Doe' });
  check('email text matches the requested format', mail.text ===
    'Good morning,\n\nPlease find the attached invoice for October 2026. Let us know if there are any questions!\n\nThank you for your business,\n\nJane Doe',
    JSON.stringify(mail.text));
  check('email html includes signature', mail.html.indexOf('<p>Thank you for your business,</p><div><b>Jane Doe</b></div>') >= 0);
  check('no signature leaves the closing line last', invoiceEmail_('Good afternoon', 'October 2026', { html: '', text: '' }).text.slice(-29) === 'Thank you for your business,\n');
  check('signature html to text', htmlToText_('<div>Jane Doe<br>Example &amp; Co</div>') === 'Jane Doe\nExample & Co');
  check('emails parsed and junk dropped', sameList(parseEmails_('a@x.org; b@y.org, not-an-email'), ['a@x.org', 'b@y.org']));

  log('--- Invoice recipients (Contact and Email columns)');
  const contactRow = HEADER.map(h => ({ 'Customer': 'Two Contacts Inc', 'Contact': 'First Name1 Last Name1, First Name2 Last Name2',
    'Email': 'thefirstperson@domain.org, thesecondperson@domain.org' })[h] || '');
  const typoRow = HEADER.map(h => ({ 'Customer': 'Typo Town', 'Contact': 'Pat Doe, Sam Roe', 'Email': 'pat@town.org, sam@town' })[h] || '');
  const cc = buildClients_(HEADER, [contactRow, typoRow], fmtDate);
  const two = cc.byCustomer[norm_('Two Contacts Inc')];
  check('both names and both emails read from the Clients tab', sameList(two.contacts, ['First Name1 Last Name1', 'First Name2 Last Name2']) &&
    sameList(two.emails, ['thefirstperson@domain.org', 'thesecondperson@domain.org']) && two.badEmails.length === 0, JSON.stringify(two.contacts));
  const r2 = recipients_(two.contacts, two.emails);
  check('names matched to emails in order', JSON.stringify(r2.to) === JSON.stringify(
    ['"First Name1 Last Name1" <thefirstperson@domain.org>', '"First Name2 Last Name2" <thesecondperson@domain.org>']) && r2.note === '', JSON.stringify(r2));
  const typo = cc.byCustomer[norm_('Typo Town')];
  check('email typo is caught, not dropped silently', sameList(typo.badEmails, ['sam@town']) && sameList(typo.emails, ['pat@town.org']));
  const r3 = recipients_(['Pat Doe'], ['pat@town.org', 'sam@town.org']);
  check('1 name, 2 emails: both addresses kept, names left off, with a note', JSON.stringify(r3.to) === '["pat@town.org","sam@town.org"]' &&
    r3.note.indexOf('1 name(s) but Email has 2') >= 0, JSON.stringify(r3));
  const r4 = recipients_([], ['a@x.org', 'b@x.org']);
  check('no contact names: addresses only, no note', JSON.stringify(r4.to) === '["a@x.org","b@x.org"]' && r4.note === '');
  check('semicolons and extra spaces work too', sameList(parseNames_(' Ann  Lee ; Bo Diaz,'), ['Ann Lee', 'Bo Diaz']));
  check('quotes in a name are dropped', recipients_(['Robert "Bob" Smith'], ['bob@x.org']).to[0] === '"Robert Bob Smith" <bob@x.org>');

  log('--- Cc and Bcc settings');
  check('Cc/Bcc settings start blank', ['INVOICE_CC', 'INVOICE_BCC', 'KICKBACK_CC', 'KICKBACK_BCC'].every(k => SETTINGS[k] === ''));
  const blank = copyOptions_(SETTINGS, 'INVOICE');
  check('blank settings add nothing', JSON.stringify(blank.opts) === '{}' && blank.summary === '' && blank.error === '', JSON.stringify(blank));
  const missing = copyOptions_({}, 'KICKBACK');
  check('missing settings add nothing', JSON.stringify(missing.opts) === '{}' && missing.summary === '' && missing.error === '');
  const mixed = copyOptions_({ INVOICE_CC: 'a@x.org; b@y.org,', INVOICE_BCC: ' c@z.org ' }, 'INVOICE');
  check('mixed separators parsed', JSON.stringify(mixed.opts) === '{"cc":"a@x.org, b@y.org","bcc":"c@z.org"}' &&
    mixed.summary === 'Cc: a@x.org, b@y.org\nBcc: c@z.org' && mixed.error === '', JSON.stringify(mixed));
  check('invoice settings do not copy kick-backs', JSON.stringify(copyOptions_({ INVOICE_CC: 'a@x.org' }, 'KICKBACK').opts) === '{}');
  const typoCopy = copyOptions_({ KICKBACK_BCC: 'ok@x.org, sam@town' }, 'KICKBACK');
  check('typo in a setting is an error naming the setting', /\nKICKBACK_BCC: "sam@town"$/.test(typoCopy.error), typoCopy.error);
  check('a name next to an address is an error', copyOptions_({ INVOICE_CC: 'Jane <jane@x.org>' }, 'INVOICE').error.indexOf('INVOICE_CC: "Jane"') >= 0);

  log('--- Kick-back emails');
  const kbRows = [['10/15/2026', 'Riverside Academy', '9:00 AM to 10:25 AM', '1.42', 'RVA - Onsite - ticket backlog <tickets>',
    'Length 1:25 (1.42 hrs) is not in 15-minute steps']];
  const kb = kickbackEmail_('Sam', 'October 2026', kbRows, { html: '<b>Jane Doe</b><br>Example Org', text: 'Jane Doe\nExample Org' });
  const kbEnd = '\n\nThanks,\n\nJane Doe\nExample Org';
  check('kick-back text ends with Thanks and the signature', kb.text.slice(-kbEnd.length) === kbEnd, JSON.stringify(kb.text.slice(-40)));
  check('kick-back html ends with the signature', /<p>Thanks,<\/p><div><b>Jane Doe<\/b><br>Example Org<\/div>$/.test(kb.html), kb.html.slice(-80));
  check('kick-back lists the entry and escapes it in html', kb.text.indexOf('- 10/15/2026 | Riverside Academy | 9:00 AM to 10:25 AM | 1.42') >= 0 &&
    kb.html.indexOf('ticket backlog &lt;tickets&gt;') >= 0 && kb.html.indexOf('<th align="left">What to fix</th>') >= 0);
  const kbNoSig = kickbackEmail_('Sam', 'October 2026', kbRows, { html: '', text: '' });
  check('kick-back with no signature ends with Thanks', kbNoSig.text.slice(-8) === 'Thanks,\n' && /<p>Thanks,<\/p>$/.test(kbNoSig.html));

  log('--- Clockify paging and time limit (Clockify replies are faked)');
  const realRequest = clockifyRequest_;
  const realConsole = typeof console !== 'undefined' ? console : undefined;
  console = { log: () => {}, warn: () => {}, error: () => {} };
  let calls = 0;
  clockifyRequest_ = () => { calls++; return { data: [{ id: 'a' }, { id: 'b' }], headers: { 'Last-Page': 'false' } }; };
  const same = clockifyPaged_('/x', {}, 200);
  check('stops when Clockify keeps sending the same page', same.length === 2 && calls === 2, `${same.length} items, ${calls} calls`);
  calls = 0;
  clockifyRequest_ = (path, p) => { calls++; return { data: p.page < 3 ? [{ id: 'p' + p.page }] : [{ id: 'p3' }], headers: { 'Last-Page': p.page === 3 ? 'true' : 'false' } }; };
  const paged = clockifyPaged_('/x', {}, 1);
  check('reads pages until Last-Page is true', paged.length === 3 && calls === 3, `${paged.length} items, ${calls} calls`);
  const toasts = [];
  const fakeSs = { toast: (msg) => toasts.push(msg) };
  const run = startRun_(fakeSs, 'Test');
  run.note('First step');
  check('progress is shown as a toast', toasts[0] === 'First step' && run.step === 'First step');
  const savedMax = SETTINGS.MAX_RUN_MINUTES;
  SETTINGS.MAX_RUN_MINUTES = -1;
  let stopped = '';
  clockifyRequest_ = () => ({ data: [{ id: 'z' }], headers: {} });
  try { clockifyPaged_('/x', {}, 200, run); } catch (e) { stopped = e.message; }
  check('a run over the time limit stops with a clear message', stopped.indexOf('Stopped after') === 0, stopped);
  SETTINGS.MAX_RUN_MINUTES = savedMax;
  clockifyRequest_ = realRequest;
  console = realConsole;

  log('');
  log(`${passed} passed, ${failed} failed`);
  return out.join('\n');
})();
