# Setup

Do this once for each billing Google Sheet. It takes about 20 minutes. If something goes wrong, see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Before you start

- Open the Google Sheet you bill from, or create one.
- Make sure you're an admin in your Clockify workspace.
- Be signed in to Google with the Gmail account the emails should come from.

## Step 1: Add the Clients tab

1. In the Google Sheet, go to **File > Import > Upload** and choose [sample.xlsx](sample.xlsx).
2. Set **Import location** to **Insert new sheet(s)**, then click **Import data**. Never choose "Replace spreadsheet".
3. Check that the new tab is named exactly `Clients`.
4. Click the **E** column header (Billing ID), Shift+click **F** (Remit #), and go to **Format > Number > Plain text**. This keeps billing IDs like `1003-2` from turning into dates.

## Step 2: Enter your customers

1. Replace the sample rows with your own customers, one row per customer. The Notes column in the sample explains each example.
2. Use "The Clients tab" in [USAGE.md](USAGE.md) to see what goes in each column.
3. Give every customer you'll invoice an email address. For more than one contact, separate the names in **Contact** and the addresses in **Email** with commas, in the same order.
4. Add a row with Billing type **Ignore** for any Clockify client you never bill, such as your own internal time.
5. Delete any sample rows you don't need.

## Step 3: Get your Clockify API key

In Clockify, open your profile settings, find the API section, and generate a key. Keep it for Step 7.

## Step 4: Add the script

1. In the Google Sheet, go to **Extensions > Apps Script**.
2. If the editor shows only an empty `function myFunction() {}`, delete it. If there's other code you use, leave it alone. Instead, click **+** next to **Files**, choose **Script**, and name the new file `BillingAudit`.
3. Paste in the entire contents of `BillingAudit.gs` from the latest release on this project's Releases page.
4. Press **Ctrl+S** to save.

## Step 5: Turn on the Gmail service

This lets the script add your Gmail signature to the drafts it creates.

1. In the editor's left sidebar, click **+** next to **Services**.
2. Choose **Gmail API** and click **Add**. Leave the name as `Gmail`.

## Step 6: Give the script permission

1. In the function list next to the **Run** button, choose **authorize**, then click **Run**.
2. Choose your account and click **Allow**. If you see "Google hasn't verified this app", click **Advanced**, then **Go to (your project name)**, then **Allow**.
3. When the log at the bottom says "Authorized", close the editor tab.

Use the editor's Run button only for `authorize`. Do everything else from the **Billing** menu in the sheet.

## Step 7: Connect to Clockify

1. Reload the Google Sheet. A **Billing** menu appears after a few seconds.
2. Go to **Billing > Set Clockify API key** and paste your key. You'll see which Clockify workspace you're connected to.
3. Go to **Billing > Test Clockify connection**. Check that everyone who logs time is listed.
4. Go to **Billing > Check Clients tab against Clockify**. For each Clockify client it lists:
   - **If it's a customer:** type its exact Clockify name in that customer's **Clockify client** cell.
   - **If you never bill it:** add a row for it with Billing type **Ignore**.

   Run the check again until it says every Clockify client is on the Clients tab.

## Step 8: Check the settings (optional)

The top of the script has a few settings. To change one, go to **Extensions > Apps Script**, change only the value after the colon, and save.

| Setting | What it controls | Starts as |
|---|---|---|
| `INVOICE_EMAIL_SUBJECT` | Subject line of invoice emails, for example `Acme Consulting Invoice` | `Invoice` |
| `EMAIL_SIGNATURE` | Signature used when your Gmail signature can't be found | blank |
| `INVOICE_CC`, `INVOICE_BCC` | Addresses copied (Cc) or blind-copied (Bcc) on every invoice email, separated by commas, for example `billing@example.org` | blank |
| `KICKBACK_CC`, `KICKBACK_BCC` | The same, for kick-back emails | blank |
| `FISCAL_YEAR_START_MONTH` | First month of your fiscal year (1 is January). With `7` (July), month tabs are named like `November 26-27`. | `1` (January) |
| `BILLABLE_ONLY` | `true` counts only time marked billable in Clockify toward Hourly customers' hours. `false` counts all time. Flat and Track only customers always count all time. | `false` |
| `LONG_ENTRY_HOURS` | Entries longer than this get flagged | `9` |
| `FILLER_WORDS` | Words that don't count as detail in a description. Add or remove words in lowercase, each in quotes and followed by a comma, like `'onsite',`. | Common words like `onsite`, `remote`, `support`, `the` |

You're set up. Turn to [USAGE.md](USAGE.md) for the monthly routine.

## Updating the script later

1. Go to **Extensions > Apps Script** and open the script file.
2. Write down any settings you changed.
3. Select all the code, paste in the new version, and put your settings back.
4. Save, then reload the Google Sheet.

Your API key, the Gmail service, and permissions carry over. If Google asks for permission again, allow it.
