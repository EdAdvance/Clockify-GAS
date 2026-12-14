# Troubleshooting

Find the message you see, then follow the fix. Parts in parentheses, like (name), change each time.

## Any Billing menu item

Some messages show inside another one, like "Pull and audit stopped", "Check failed", or "Clockify connection failed". Look up the text inside.

| Message | Why | Fix |
|---|---|---|
| No Clockify API key yet. Use Billing > Set Clockify API key first. | The key hasn't been entered in this Google Sheet. | Go to **Billing > Set Clockify API key**. |
| Clockify did not accept the API key. | The key is wrong, or it was deleted or replaced in Clockify. | Generate a new key in Clockify and set it again. |
| That key did not work | The key you just pasted was rejected. Your old key is still in place. | Check that you copied the whole key, then try again. |
| Clockify rate limit reached. | Clockify's Free plan allows 30 requests an hour, and a pull uses about 10 to 15. | Wait up to an hour and try again. A paid Clockify plan removes this limit. |
| Clockify error (number) on (address) | Clockify had a problem or is down. | Wait a few minutes and try again. If it keeps happening, send the message to whoever maintains the script. |
| Clockify returned too many pages | Clockify sent far more data than expected. | Send the message to whoever maintains the script. |
| No "Clients" tab found. | The Clients tab is missing or was renamed. | Name the tab exactly `Clients`. See Step 1 of [SETUP.md](SETUP.md). |
| The Clients tab needs a "Customer" header in row 1. | Row 1 of the Clients tab was changed. | Put `Customer` back in row 1, above the customer names. |
| "(text)" isn't a month in YYYY-MM form | The month was typed in another format. | Type it like `2026-11`, or leave it blank for last month. |

## Pull and audit a month

| Message | Why | Fix |
|---|---|---|
| Stopped after 5 minutes. ... Last step: (step) | The pull got stuck, usually because Clockify was slow. A normal pull takes under a minute. | Try again. If it stops again, send the message and the run log (see "Getting help") to whoever maintains the script. |
| Skipped (user): Clockify would not return their entries | Your Clockify account can't see that person's time. | Make sure you're an admin in the Clockify workspace, then pull again. |
| Exceeded maximum execution time | The run waited on a question box nobody saw. This usually happens when it was started from the Run button in the Apps Script editor. | Start it from the **Billing** menu in the sheet. Use the editor's Run button only for `authorize`. |

## Draft kick-back emails

| Message | Why | Fix |
|---|---|---|
| Run Billing > Pull and audit a month first. | There's no audit to draft from yet. | Pull and audit a month first. |
| Nothing to kick back | No entries are marked Fix without a Status, and none are marked Kick back. | Nothing to do. |
| Skipped (no email on file): (user) | That user has no email address in Clockify. | Add their email in Clockify, or email them yourself. |
| No signature was added. | The script couldn't find your signature. | See "Email signature" below. |
| The same entries were drafted again | Every run drafts all entries still marked Kick back. | Set entries to `Fixed` or `OK` once they're handled. Delete the extra drafts in Gmail. |
| Fix the email address(es) in these settings ... | A Cc or Bcc setting has a typo, or a name next to an address. | Fix it at the top of the script. Use addresses only, separated by commas. No drafts were created. |

## Write hours to month tab

| Message | Why | Fix |
|---|---|---|
| Run Billing > Pull and audit a month first. | There's no audit to write from yet. | Pull and audit the month first. |
| "(tab)" already exists, but its columns aren't the ones this script uses | A tab with that month's name was made by hand or in another layout. | Rename that tab, for example by adding "old" to the end, and run this again. The script creates a new one. |
| "(tab)" has something in row (number), below the Total row | Updating the tab rewrites and re-sorts its rows, so that cell would be lost. | Move it to another tab, then run this again. |
| "(tab)" has something in row (number), in a row with no Customer | That row would be dropped, often because a customer's name was cleared but not the rest of its row. | Delete the whole row, or move what you need to another tab, then run this again. |
| "(tab)" has something in row (number), right of the "Note" column | Re-sorting would leave that cell next to the wrong customer. | Move that column to another tab, then run this again. |
| No changes | The month tab already matches the audit. | Nothing to do. |
| Heads up: (number) entries marked Fix are not resolved yet. | Some Fix entries aren't set to OK or Fixed. | Click Cancel and deal with them first, or OK to write anyway. |
| Not added (not on the Clients tab yet): (names) | These Clockify clients have hours but no Clients row. | Add them to the Clients tab (or fill in **Clockify client**), pull again, then write again. |

## Add a customer to month tab

| Message | Why | Fix |
|---|---|---|
| More than one customer matches | The name you typed fits several customers. | Type more of the name. |
| No customer on the Clients tab matches that. | The name isn't on the Clients tab, or its Billing type is Ignore. | Check the spelling, or add the customer to the Clients tab. |
| (customer) is already on "(tab)" | That customer already has a row. | Edit the existing row. |
| "(tab)" already exists, but its columns aren't the ones this script uses | See "Write hours to month tab" above. | Rename that tab and run this again. |
| "(tab)" has something in row (number) | See "Write hours to month tab" above. | Move it to another tab, then run this again. |

## Draft invoice emails

| Message | Why | Fix |
|---|---|---|
| There is no "(tab)" tab yet. | That month's tab hasn't been created. | Run **Billing > Write hours to month tab** first. |
| "(tab)" already exists, but its columns aren't the ones this script uses | See "Write hours to month tab" above. | Rename that tab and create a new one. |
| Nothing to draft | No customer is marked Invoice this month? = Yes without an Email drafted date. | Set **Invoice this month?** to Yes. To draft a customer again, clear its **Email drafted** cell. |
| Skipped: (customer): not on the Clients tab | The name on the month tab doesn't match the Clients tab. | Make the spelling match. |
| Skipped: (customer): no email on the Clients tab | That customer's Email cell is blank. | Add an email address, then run it again. |
| Skipped: (customer): fix the Email cell ... isn't an email address | The Email cell has a typo, like `name@domain` with nothing after it. | Fix the address, then run it again. Customers already drafted aren't drafted twice. |
| Note: Contact has (number) name(s) but Email has (number) address(es) | Contact and Email have different numbers of entries. | The draft still goes to every address, just without names. To include names, make the two lists match. |
| No signature was added. | The script couldn't find your signature. | See "Email signature" below. |
| Fix the email address(es) in these settings ... | A Cc or Bcc setting has a typo, or a name next to an address. | Fix it at the top of the script. Use addresses only, separated by commas. No drafts were created. |

## Messages from Google

| Message | Why | Fix |
|---|---|---|
| Authorization required, or Google hasn't verified this app | Normal for a script you add yourself. | Follow Step 6 of [SETUP.md](SETUP.md). |
| You do not have permission to call (something) | Permission wasn't fully granted, or the script was updated. | Run `authorize` from the editor again (Step 6 of [SETUP.md](SETUP.md)). |
| Script function not found: (name) | The script is missing or was only partly pasted. | Paste the whole script again, save, and reload the sheet. |
| Service invoked too many times for one day | Google's daily limit for Gmail drafts was reached. | Try again tomorrow. |

## Problems without a message

| Problem | Why | Fix |
|---|---|---|
| The Billing menu doesn't appear | The sheet hasn't finished loading, or the script wasn't saved. | Reload the sheet and wait a few seconds. If it's still missing, open **Extensions > Apps Script**, check the script is there, and save. |
| A Billing ID turned into a date | The Billing ID or Remit # column isn't set to plain text. | Select both columns, choose **Format > Number > Plain text**, and retype the value. |
| A customer name is red on the month tab | It doesn't match any customer on the Clients tab. | Make the spelling match exactly. |
| Amount is blank on the month tab | The customer's Billing type is Other, or the name is red. | For Other, type the amount. Otherwise fix the name. |
| Amount is $0.00 for an Hourly customer | Its Hourly rate on the Clients tab is blank. | Fill in the rate. |
| A customer with hours is missing from the month tab | Its Billing type is Other or Ignore, or its Clockify name doesn't match. | Run **Billing > Check Clients tab against Clockify** and fix what it lists. |
| Statuses and notes on the audit tabs are gone | They're kept only when you pull the same month again. | Pulling a different month starts fresh. |
| Hours look wrong after users fixed entries | The audit shows Clockify as of your last pull. | Pull the month again, then write the month tab again. |

## Email signature

Gmail adds your signature only to emails you write in Gmail, so the script adds it to its drafts itself. If drafts come out without one:

1. In **Extensions > Apps Script**, check that **Gmail** is listed under Services. If you just added it, run `authorize` again.
2. In Gmail, go to **Settings > See all settings > General > Signature**. Make sure a signature is saved and chosen under "For new emails use", then click **Save Changes**.
3. If your organization adds signatures automatically, the script can't see them. Type your signature in the `EMAIL_SIGNATURE` setting at the top of the script, using `\n` for each new line.

## Getting help

Every run is logged step by step. To find the log, go to **Extensions > Apps Script > Executions** and click the newest run. Send that log, along with the message you saw, to whoever maintains the script.
