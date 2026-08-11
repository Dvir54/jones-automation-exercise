# Jones Automation Exercise — Playwright

Automates the lead form at <https://test.netlify.app/>: fills the five fields, changes the
employee range, screenshots the filled form, submits it, and verifies the thank-you page.

## Requirements

- Node.js 18 or newer (developed on 22.14.0)

## Install

```bash
npm install
npx playwright install chromium
```

## Run

```bash
npm start          # headless (default)
HEADED=1 npm start # visible browser, slowed down, to watch the flow
```

On Windows PowerShell, use `$env:HEADED="1"; npm start` for headed mode.

Exit code is `0` on success and `1` on failure.

## What it does

| # | Assignment requirement | How it is verified |
|---|------------------------|--------------------|
| 1 | Type values in Name, Email, Phone, Company, Website | Each value is read back from the DOM and compared |
| 2 | Screenshot before clicking "Request a call back" | All five fields are confirmed non-empty, then the PNG is confirmed on disk |
| 3 | *Bonus:* change Number of Employees 1-10 → 51-500 | Asserts the dropdown reads `51-500` after the change |
| 4 | Click "Request a call back" | — |
| 5 | `console.log` on the thank-you page | Waits for both the `/thank-you.html` URL **and** the "Thank You!" heading |

After submitting, the automation also compares the values it typed against the query string
of the landed URL. That check reports but never fails the run — it verifies site behaviour
the assignment does not ask about.

Screenshots are written to `artifacts/`, timestamped so runs do not overwrite each other. A
failed run additionally writes `*_FAILURE.png` and names the step that failed.

## Sample output

```
[..] Starting run (headless)
[OK] Landing page loaded: https://test.netlify.app/
[OK] Filled Name = "John Tester"
[OK] Filled Email = "test@example.com"
[OK] Filled Phone = "050-1234567"
[OK] Filled Company = "Acme Corp"
[OK] Filled Website = "https://www.example.com"
[OK] Employees changed 1-10 -> 51-500
[OK] Screenshot before submit: artifacts\..._before-submit.png
[OK] Clicked "Request a call back"
Reached the thank you page
[OK] Landed URL: https://test.netlify.app/thank-you.html?name=John+Tester&email=test%40example.com&...
[OK] Screenshot of thank you page: artifacts\..._thank-you.png
[OK] Query string carried name = "John Tester"
...
[OK] Run finished successfully
```

## Notes on the site under test

Two defects found while automating it:

1. **The Website field rejects its own placeholder.** The input is `type="url"`, which
   requires a scheme, but its placeholder suggests `example.com`. A user who follows the hint
   is blocked from submitting with no error message shown. The automation submits
   `https://www.example.com` to work around this.
2. **The form submits over GET**, so the lead's details land in the URL. Confirmed by running
   it — the browser arrives at:

   ```
   /thank-you.html?name=John+Tester&email=test%40example.com&phone=050-1234567
                  &company=Acme+Corp&website=https%3A%2F%2Fwww.example.com
                  &number_of_employees=51-500
   ```

   Name, email and phone therefore leak into browser history, server access logs, and the
   `Referer` header sent to the third-party CDN hosting the page's assets.
