# Using the billing script

Everything is in the **Billing** menu of your Google Sheet. Nothing is ever sent: every email is a Gmail draft you review first. If you see a message you don't understand, look it up in [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Monthly routine

1. **Pull and audit.** Go to **Billing > Pull and audit a month**. Press OK to use last month, or type a month like `2026-11`.
   - Progress shows in the bottom-right corner. It usually takes under a minute.
   - The results go to the **Audit Summary** and **Audit Entries** tabs. See "Reading the audit" below.
2. **Review the audit.** Look at the yellow rows on Audit Summary, then the red and yellow rows on Audit Entries. Set each entry's **Status**.
3. **Send kick-backs.** Go to **Billing > Draft kick-back emails**.
   - It creates one Gmail draft per Clockify user, listing their entries marked **Fix** (with no Status) or marked **Kick back**.
   - If the `KICKBACK_CC` or `KICKBACK_BCC` setting is filled in, every draft copies those addresses.
   - Those entries are then marked **Kick back**.
   - Review the drafts and send them from Gmail.
4. **Pull again after fixes.** Once users fix their entries, pull the same month again.
   - The **Since last pull** column shows which entries are new or changed.
   - Your statuses and notes stay.
   - Set fixed entries to **Fixed**, so they aren't drafted again.
5. **Write the month tab.** Go to **Billing > Write hours to month tab**. It uses the month you last pulled, shows every change, and asks before writing. It creates the month tab if it doesn't exist yet.
6. **Add anything not in Clockify.** For a customer with Billing type **Other**, or a catch-up charge, go to **Billing > Add a customer to month tab**. Then type its **Hours this month**, its **Amount** if needed, and set **Invoice this month?**.
7. **Enter the invoices** in your billing system, using each row's Customer, Billing ID, Hours this month, and Rate. Then type the **Invoice #** (and **Batch #**, if your billing system uses batches) on the month tab.
8. **Draft invoice emails.** Go to **Billing > Draft invoice emails** and choose the month.
   - It creates one draft for each customer marked **Invoice this month? = Yes** that has no **Email drafted** date yet.
   - It shows who each draft goes to before creating anything.
   - Attach each customer's invoice PDF in Gmail, then send.

### The invoice email

- **To:** every contact on the customer's Clients row, with their names
- **Cc / Bcc:** the `INVOICE_CC` and `INVOICE_BCC` settings, if filled in
- **Subject:** the `INVOICE_EMAIL_SUBJECT` setting
- **Body:**

  > Good morning,
  >
  > Please find the attached invoice for November 2026. Let us know if there are any questions!
  >
  > Thank you for your business,
  >
  > (your signature)

The greeting says "Good morning" before noon and "Good afternoon" after, based on when you create the drafts. Edit it in Gmail if you send later.

## Reading the audit

### Audit Summary

There's one row per customer. Rows that need a look are yellow, say **Check**, and are listed first. For each customer you'll see:
- this month's hours against expected hours
- last month's hours
- the year so far against expected, with the pace as a percentage
- how many entries need fixing or reviewing

Set **Status** to `OK` or `Follow up`, and add **Your note** if you like.

| Note | What it means |
|---|---|
| Not on the Clients tab | A Clockify client has hours but no row on the Clients tab. |
| Marked inactive on the Clients tab but has hours | Active is No, but someone logged time to that customer. |
| No expected hours on the Clients tab | An Hourly customer has hours but a blank Expected hrs/month. |
| Expected hours but none logged | The customer expects hours, but nobody logged any. |
| This month +60% vs expected | This month is at least 50% above or below expected. |
| Year to date at 70% of expected | The year so far is under 85% or over 115% of expected. |
| 3 entries to fix | That many entries for this customer are marked Fix. |
| Contract: Expired (or another status), Contract expired 6/30/2026 | The contract needs attention. |
| Flat fee, Track only, Billing type Other | A reminder of how the customer is billed. |

### Audit Entries

There's one row per time entry, oldest first. Use the filter buttons in the header row to see one customer or one user.
- **Fix** rows are red. Send these back to the user who logged them.
- **Review** rows are yellow. They're worth a look, but may be fine.
- The **Issues** column says why the row is flagged.

Set **Status** to `OK` (fine as is), `Kick back` (send to the user), or `Fixed`. Statuses and notes stay when you pull the same month again. They start fresh when you pull a different month.

| Issue | Severity |
|---|---|
| No description, or fewer than 2 real words after taking out the customer's name and filler like "on site" or "remote" (the `FILLER_WORDS` setting in [SETUP.md](SETUP.md)) | Fix |
| Exactly 2 real words, like "ticket backlog" | Review |
| Length isn't in 15-minute steps (0.25 hours). Start and end times can be anything. | Fix |
| Overlaps another entry by the same user | Fix |
| Timer still running | Fix |
| No client or project | Fix |
| Longer than 9 hours | Review |
| Logged on a weekend | Review |
| Marked non-billable for an Hourly customer | Review |

Time off, breaks, and customers with Billing type Ignore are left out.

Time marked non-billable in Clockify counts toward an Hourly customer's hours unless the `BILLABLE_ONLY` setting is `true` (see [SETUP.md](SETUP.md)). Either way, the entry is still listed and audited.

## The month tab

There's one tab per month, named for the month and fiscal year, like `November 2026` (or `November 26-27` if your fiscal year starts mid-year). It lists each customer with hours that month, A to Z, then a Total row.

| Column | Who fills it in |
|---|---|
| Customer, Hours this month | The script, from the audit |
| Billing ID, Billing type, Rate, Amount | Filled in automatically from the Clients tab |
| Invoice this month? | The script: Yes for Hourly and Flat, No for Track only. You can change it, but "Write hours to month tab" sets it back on rows with hours, and its list of changes shows that. |
| Batch #, Invoice #, Note | You |
| Email drafted | The script, when it drafts the invoice email |

- **Running "Write hours to month tab" again** updates hours. It never changes Batch #, Invoice #, Email drafted, or Note.
- **Values you type over** Billing ID, Billing type, Rate, or Amount are kept. To go back to the Clients tab value, delete what you typed; it fills back in the next time the script updates the tab.
- **If a customer's hours drop to zero** after a fix, the script removes the row it added. It keeps the row if you've typed a batch, invoice #, or note.
- **Rows you added yourself** are never removed.
- **Don't type below the Total row, in a row without a Customer, or in columns after Note.** To remove a customer, delete its whole row. Updating the tab rewrites and re-sorts its rows, so the script stops and tells you where instead.
- **A customer name in red** doesn't match any customer on the Clients tab. Fix the spelling.
- **Changes on the Clients tab**, like a new rate, show up on every month tab in the sheet, including past months.

## The Clients tab

There's one row per customer. The script finds columns by their header name, so you can move columns or add your own, but don't change the header names. Keep Customer in column A, because month tabs look customers up there.

| Column | What to put in it |
|---|---|
| Customer | The customer's name, as you want it on the month tab. Required. |
| Active | `Yes`, or `No` for customers you no longer serve. |
| Clockify client | The customer's client name in Clockify, if it's different from Customer. |
| Other names | Short names people use for the customer in Clockify descriptions, like `MGSD`, separated by commas. These don't count as detail in a description. |
| Billing ID | The customer's ID in your billing system, if it has one. The month tab shows it with the remit, like `1003 / Remit 2`. |
| Remit # | The remit number in your billing system, if it uses one. Blank counts as 0. |
| Billing type | How the customer is billed. See the next table. |
| Hourly rate | For Hourly customers. |
| Flat monthly amount | For Flat customers. |
| Expected hrs/month | The hours the customer's contract expects each month. The audit compares against this. |
| Contract end | The date the customer's contract ends. Past dates turn red and show in the audit. |
| Contract status | `Active`, `Expired`, `Not on file`, `Month to month`, or `Not needed`. |
| Contact | Contact names, separated by commas. |
| Email | Email addresses, separated by commas, in the same order as Contact. |
| Contract terms, Notes, and any other columns | For your own reference. The script doesn't use them. |

| Billing type | On the month tab |
|---|---|
| Hourly | Hours x hourly rate. Invoice Yes. |
| Flat | The flat monthly amount, whatever the hours. Hours are shown for reference. Invoice Yes. |
| Track only | Hours are shown, the amount is $0, and Invoice is No. Use it for time you track but never bill. |
| Other | Not added automatically. Add it with "Add a customer to month tab" and type the amount. |
| Ignore | Never audited or listed. Use it for internal Clockify clients. |

**Changing customers:**
- **Add:** add a row. If its Clockify name is different, fill in **Clockify client**. Then run **Billing > Check Clients tab against Clockify**.
- **Edit:** change the cell. Month tabs pick up the change right away.
- **Stop billing:** set **Active** to `No`. Don't delete the row, because past month tabs still look it up.
- **Rename:** change the name on the Clients tab and on any month tab where it appears.

## Once a year

When a new fiscal year starts:

1. Create the new year's Google Sheet.
2. Copy the Clients tab into it: right-click the tab, choose **Copy to > Existing spreadsheet**, and pick the new sheet. Rename the copy to `Clients`.
3. Update rates, expected hours, and contract dates.
4. In the new sheet, repeat Steps 4 to 7 of [SETUP.md](SETUP.md).
