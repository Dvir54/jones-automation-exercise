'use strict';

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CONFIG = {
  baseUrl: 'https://test.netlify.app/',
  lead: {
    name: 'John Tester',
    email: 'test@example.com',
    phone: '050-1234567',
    company: 'Acme Corp',
    // Must include the scheme: the field is type="url" and rejects a bare "example.com".
    website: 'https://www.example.com',
  },
  employees: {
    target: '51-500',
  },
  timeout: 15000,
  headed: process.env.HEADED === '1',
  artifactsDir: 'artifacts',
};

// The five fields required by the brief, in the order they appear on the page.
const FIELDS = [
  { label: 'Name', key: 'name' },
  { label: 'Email', key: 'email' },
  { label: 'Phone', key: 'phone' },
  { label: 'Company', key: 'company' },
  { label: 'Website', key: 'website' },
];

// ASCII markers only - this log is the evidence of a run and must survive any console.
const log = {
  info: (msg) => console.log(`[..] ${msg}`),
  ok: (msg) => console.log(`[OK] ${msg}`),
  warn: (msg) => console.log(`[WARN] ${msg}`),
  fail: (msg) => console.error(`[FAIL] ${msg}`),
};

let currentStep = 'startup';

async function step(name, fn) {
  currentStep = name;
  await fn();
}

function assertEquals(actual, expected, what) {
  if (actual !== expected) {
    throw new Error(`${what}: expected "${expected}" but found "${actual}"`);
  }
}

function timestamp() {
  // Colons and dots are not legal in Windows filenames.
  return new Date().toISOString().replace(/[:.]/g, '-');
}

async function capture(page, label) {
  fs.mkdirSync(CONFIG.artifactsDir, { recursive: true });
  const file = path.join(CONFIG.artifactsDir, `${timestamp()}_${label}.png`);

  await page.screenshot({ path: file, fullPage: true });

  if (!fs.existsSync(file)) {
    throw new Error(`Screenshot was not written to disk: ${file}`);
  }
  return file;
}

async function openLandingPage(page) {
  await page.goto(CONFIG.baseUrl, { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('button', { name: 'Request a call back' })
    .waitFor({ state: 'visible' });
  log.ok(`Landing page loaded: ${page.url()}`);
}

async function fillLeadForm(page) {
  for (const field of FIELDS) {
    const value = CONFIG.lead[field.key];
    const input = page.getByLabel(field.label);

    await input.fill(value);

    // Read back rather than trusting fill() - proves the value reached the DOM.
    assertEquals(await input.inputValue(), value, `${field.label} field`);
    log.ok(`Filled ${field.label} = "${value}"`);
  }
}

async function selectEmployeeRange(page) {
  const select = page.getByLabel('Number of Employees');

  // Recorded for the log only - the end state is what gets asserted.
  const before = await select.inputValue();

  // The <option> elements carry no value attribute, so select by label, not by value.
  await select.selectOption({ label: CONFIG.employees.target });

  assertEquals(
    await select.inputValue(),
    CONFIG.employees.target,
    'Employees dropdown after the change'
  );

  log.ok(`Employees changed ${before} -> ${CONFIG.employees.target}`);
}

async function captureBeforeSubmit(page) {
  // The screenshot is the evidence for R2, so confirm it will actually show a filled form.
  for (const field of FIELDS) {
    const value = await page.getByLabel(field.label).inputValue();
    if (value === '') {
      throw new Error(`${field.label} is empty at screenshot time`);
    }
  }

  const file = await capture(page, 'before-submit');
  log.ok(`Screenshot before submit: ${file}`);
}

async function submitForm(page) {
  await page.getByRole('button', { name: 'Request a call back' }).click();
  log.ok('Clicked "Request a call back"');
}

async function verifyThankYouPage(page) {
  // Two independent signals: the navigation landed, and the page is really the thank-you page.
  await page.waitForURL(/thank-you\.html/, { timeout: CONFIG.timeout });
  await page
    .getByRole('heading', { name: 'Thank You!' })
    .waitFor({ state: 'visible' });

  // R5: the line the brief explicitly asks for.
  console.log('Reached the thank you page');

  log.ok(`Landed URL: ${page.url()}`);

  const file = await capture(page, 'thank-you');
  log.ok(`Screenshot of thank you page: ${file}`);

  checkSubmittedQueryString(page);
}

// Soft check: reports but never throws. The brief does not ask for this, so a change in
// how the site handles submissions must not red-flag an automation that did its job.
function checkSubmittedQueryString(page) {
  let params;
  try {
    params = new URL(page.url()).searchParams;
  } catch (error) {
    log.warn(`Could not parse the landed URL: ${error.message}`);
    return;
  }

  // The form field names match the CONFIG.lead keys exactly, plus the select's name.
  const expected = Object.assign({}, CONFIG.lead, {
    number_of_employees: CONFIG.employees.target,
  });

  for (const [key, value] of Object.entries(expected)) {
    const actual = params.get(key);
    if (actual === value) {
      log.ok(`Query string carried ${key} = "${value}"`);
    } else {
      log.warn(
        `Query string ${key}: expected "${value}" but found ` +
          (actual === null ? 'nothing' : `"${actual}"`)
      );
    }
  }
}

async function main() {
  log.info(`Starting run (${CONFIG.headed ? 'headed' : 'headless'})`);

  const browser = await chromium.launch({
    headless: !CONFIG.headed,
    slowMo: CONFIG.headed ? 300 : 0,
  });
  const context = await browser.newContext();
  context.setDefaultTimeout(CONFIG.timeout);
  const page = await context.newPage();

  try {
    await step('Open landing page', () => openLandingPage(page));
    await step('Fill lead form', () => fillLeadForm(page));
    await step('Select employee range', () => selectEmployeeRange(page));
    await step('Screenshot before submit', () => captureBeforeSubmit(page));
    await step('Submit form', () => submitForm(page));
    await step('Verify thank you page', () => verifyThankYouPage(page));
    log.ok('Run finished successfully');
    process.exitCode = 0;
  } catch (error) {
    log.fail(`Step failed: ${currentStep}`);
    log.fail(error.message);

    // Screenshot the failure, but never let a screenshot problem mask the real error.
    try {
      const file = await capture(page, 'FAILURE');
      log.fail(`Failure screenshot: ${file}`);
    } catch (screenshotError) {
      log.fail(`Could not capture a failure screenshot: ${screenshotError.message}`);
    }

    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main();
