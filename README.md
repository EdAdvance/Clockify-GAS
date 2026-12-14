# Clockify billing for Google Sheets

A script for a billing Google Sheet. It turns the time your team logs in Clockify into monthly customer billing. It's for any team that bills customers by the hour or for a flat fee.

## What it does

- **Pulls a month of time from Clockify** and checks every entry. It flags:
  - vague descriptions
  - times that aren't in 15-minute steps
  - overlapping entries
  - running timers
  - entries with no customer
- **Compares each customer's hours** with what they're expected to use, both for the month and for the year so far.
- **Drafts emails to Clockify users** listing the entries they need to fix.
- **Builds a tab for each month** with every customer's hours, rate, and amount, ready to enter in your billing system.
- **Drafts an invoice email to each customer**, addressed to all of their contacts.

## What it doesn't do

- **It never sends email.** Every email is a Gmail draft that you review and send yourself.
- **It never changes anything in Clockify.**
- **It doesn't create invoices or attach PDFs.** You enter invoices in your billing system and attach the PDFs in Gmail.

## What you need

- A Google Sheet for billing. One sheet per fiscal year works well.
- Admin access to your Clockify workspace, so the script can see everyone's time.
- A Clockify paid plan is recommended. The Free plan allows 30 API requests an hour for the whole workspace, about two pulls an hour, while paid plans allow many requests a second. See Clockify's [API limits](https://clockify.me/help/getting-started/webhook-and-api-limitations).
- The Gmail account the emails should come from.

## Documents

| Document | Use it to |
|---|---|
| [SETUP.md](docs/SETUP.md) | Set everything up the first time. |
| [USAGE.md](docs/USAGE.md) | Do the monthly billing, read the audit, and manage customers. |
| [TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Look up a message or problem and how to fix it. |
| [sample.xlsx](docs/sample.xlsx) | Start your Clients tab. It holds made-up customers, one for each billing type. |

## Files

| Folder | What's in it |
|---|---|
| `docs/` | The guides above and the sample Clients tab |
| `apps-script/` | `BillingAudit.gs`, the script you paste into your Google Sheet. Copy it from the latest release on this project's Releases page. |
| `dev/` | Tools for whoever maintains the script |

Spreadsheets, CSV exports, and PDFs other than the sample are never added to git, so real billing data stays on your computer.

## Development

You need the current LTS release of [Node.js](https://nodejs.org).

| Command | What it does |
|---|---|
| `npm ci` | Installs the tools. Run it first. |
| `npm test` | Runs the tests against a made-up Clockify export in `dev/fixtures/`. |
| `npm run lint` | Checks the code for mistakes. |
