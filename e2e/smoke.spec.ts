import { expect, test, type Page } from '@playwright/test';

// Seed data is placed relative to today, so incident ids depend on the year. Look them up by title.
const RANSOMWARE_TITLE = 'Ransomware on the Roanoke file server';
const GREENVILLE_TITLE = 'Greenville internet circuit down, EHR unreachable';
const PHISHING_TITLE = 'Revenue-cycle mailbox compromised after a phishing email';

async function ready(page: Page, path = '/') {
  await page.goto(path);
  await expect(page.locator('main h1').first()).toBeVisible();
}

async function idOf(page: Page, title: string): Promise<string> {
  await ready(page, `/incidents?q=${encodeURIComponent(title)}`);
  const href = await page
    .locator('a.rowlink:visible, a.rl-archive-title:visible')
    .filter({ hasText: title })
    .first()
    .getAttribute('href');
  const id = href?.match(/INC-\d{4}-\d{3}/)?.[0];
  if (!id) throw new Error(`No incident titled ${title}`);
  return id;
}

const tab = (page: Page, name: RegExp) => page.getByRole('tab', { name });

test('the board explains the tool and the panel can be hidden for good', async ({ page }) => {
  const RANSOMWARE = await idOf(page, RANSOMWARE_TITLE);
  await ready(page);
  await expect(page.getByRole('heading', { name: 'Command deck.' })).toBeVisible();
  await page.getByRole('button', { name: 'Quick guide' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByTestId(`active-${RANSOMWARE}`)).toContainText(
    'Ransomware on the Roanoke file server',
  );
  await page.getByRole('button', { name: 'Hide this guide' }).click();
  await expect(page.getByRole('button', { name: 'Quick guide' })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('main h1')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quick guide' })).toHaveCount(0);
});

test('declaring an incident classifies it with the matrix and opens the room', async ({ page }) => {
  await ready(page, '/declare');
  await page.getByText('EHR outage', { exact: true }).click();
  await page.getByLabel('Title').fill('Durham phones and EHR down after a power cut');
  await page.getByRole('checkbox', { name: 'Durham' }).check();
  await page.getByLabel('First signal').fill('Durham front desk called the help desk');
  await page.getByText('Stopped at one clinic', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Declare SEV2' })).toBeVisible();
  await page.getByText('Stopped at 2+ clinics', { exact: true }).click();
  await page.getByRole('button', { name: 'Declare SEV1' }).click();
  await expect(page.locator('main h1')).toHaveText('Durham phones and EHR down after a power cut');
  await expect(page.getByTestId('timeline')).toContainText('Declared SEV1');
  await expect(page).toHaveURL(/\/incidents\/INC-\d{4}-\d{3}$/);
  const id = page.url().split('/').pop()!;
  await expect(page.getByTestId('ticker')).toContainText(id);
});

test('the quick-add line logs typed entries with prefixes and backdating', async ({ page }) => {
  const RANSOMWARE = await idOf(page, RANSOMWARE_TITLE);
  await ready(page, `/incidents/${RANSOMWARE}`);
  await page.keyboard.press('/');
  await expect(page.getByLabel('Add to the timeline')).toBeFocused();
  await page.keyboard.type('d: Restore ROA-FS01 from the 02:00 offline snapshot');
  await page.keyboard.press('Enter');
  const tl = page.getByTestId('timeline');
  const first = tl.locator('li').first();
  await expect(first).toContainText('Restore ROA-FS01 from the 02:00 offline snapshot');
  await expect(first).toContainText(/decision/i);
  await page.getByLabel('Add to the timeline').fill('-90m Help desk saw a slow file share');
  await page.keyboard.press('Enter');
  const backdated = tl.locator('li').filter({ hasText: 'Help desk saw a slow file share' });
  await expect(backdated).toHaveCount(1);
  // Ninety minutes back puts it before detection, so it sorts last in the newest-first list.
  await expect(tl.locator('li').last()).toContainText('Help desk saw a slow file share');
});

test('runbook steps tick off and roles gate who can post updates', async ({ page }) => {
  const RANSOMWARE = await idOf(page, RANSOMWARE_TITLE);
  await ready(page, `/incidents/${RANSOMWARE}?tab=runbook`);
  await expect(tab(page, /Runbook/)).toContainText('4/15');
  // Saves go through IndexedDB before the box re-renders as ticked, so click and then wait for the state.
  await page.getByTestId('step-rw-evidence').getByRole('checkbox').click();
  await expect(page.getByTestId('step-rw-evidence').getByRole('checkbox')).toBeChecked();
  await expect(tab(page, /Runbook/)).toContainText('5/15');

  await tab(page, /Updates/).click();
  await page.getByRole('radio', { name: 'OPS' }).click();
  await expect(page.getByTestId('acting-as')).toContainText('Operations');
  await expect(page.getByRole('button', { name: 'Post update' })).toBeDisabled();
  await expect(page.getByText('can post updates')).toBeVisible();

  await page.getByRole('radio', { name: 'COMMS' }).click();
  await page.getByText('Leadership', { exact: true }).click();
  const body = page.getByLabel('Message');
  await body.fill(
    'Roanoke remains isolated. Backups verified clean; restore to a rebuilt server starts at 23:00.',
  );
  await page.getByRole('button', { name: 'Post update' }).click();
  await expect(tab(page, /Updates/)).toContainText('3');
  await tab(page, /Timeline/).click();
  await expect(page.getByTestId('timeline').locator('li').first()).toContainText('Backups verified clean');
});

test('the four-factor assessment can clear a presumed breach and the commander signs it', async ({
  page,
}) => {
  const RANSOMWARE = await idOf(page, RANSOMWARE_TITLE);
  await ready(page, `/incidents/${RANSOMWARE}?tab=breach`);
  await expect(page.getByTestId('verdict')).toContainText('Presumed breach');
  await expect(page.getByTestId('obligation-individuals')).toContainText('days left');
  await expect(page.getByRole('button', { name: 'Sign determination' })).toBeDisabled();

  const notes = [
    'Scanned intake forms only: names and insurance IDs, no diagnoses.',
    'No recipient: EDR shows no outbound transfer from ROA-FS01 at all.',
    'Firewall and EDR logs show no exfiltration; data was encrypted only.',
    'Files restored from offline backup; attacker access removed within an hour.',
  ];
  for (let k = 0; k < 4; k++) {
    const factor = page.getByRole('group', { name: new RegExp(`Factor ${k + 1}`) });
    await factor.getByText('Low risk', { exact: true }).click();
    await expect(factor.getByRole('radio', { name: 'Low risk' })).toBeChecked();
    await factor.getByLabel('Evidence and reasoning').fill(notes[k]!);
    await factor.getByLabel('Evidence and reasoning').blur();
  }
  await expect(page.getByTestId('verdict')).toContainText('Low probability');
  await expect(page.getByTestId('obligation-individuals')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign determination' }).click();
  await expect(page.getByTestId('verdict')).toContainText('Determination signed by Teresa Okonkwo');

  await page.goto('/breach');
  await expect(page.getByRole('row').filter({ hasText: RANSOMWARE })).toContainText('low probability');
});

test('a postmortem is drafted from the timeline, linted for blame and published', async ({ page }) => {
  const GREENVILLE = await idOf(page, GREENVILLE_TITLE);
  await ready(page, `/incidents/${GREENVILLE}?tab=postmortem`);
  await page.getByRole('button', { name: 'Start postmortem' }).click();
  await expect(page.getByLabel('Summary (auto-filled)')).toHaveValue(/SEV2 EHR outage affecting Greenville/);
  await expect(page.getByTestId('pm-blockers')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish' })).toBeDisabled();

  const fill = async (label: string, text: string) => {
    const f = page.getByLabel(label, { exact: true });
    await f.fill(text);
    await f.blur();
  };
  await fill('What went well', 'Downtime packets were in place and the clinic kept seeing patients.');
  await fill('What went poorly', 'The carrier should have called us back sooner.');
  await expect(page.getByTestId('pm-lint')).toContainText('should have');
  await fill('What went poorly', 'The carrier ticket sat in a queue for two hours with no escalation path.');
  await expect(page.getByTestId('pm-lint')).toHaveCount(0);

  await page.getByRole('button', { name: 'Add factor' }).click();
  await fill('Contributing factor 1', 'Greenville has a single internet circuit with no failover.');
  await fill('Why 1', 'The EHR is hosted and reached over the internet.');
  await fill('Why 2', 'Greenville only has one circuit.');
  await fill('Why 3', 'A second circuit was never budgeted for small sites.');

  await expect(page.getByTestId('pm-blockers')).toHaveCount(0);
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText(/Published .* by Teresa Okonkwo/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark closed' })).toBeEnabled();
});

test('overdue action items can be closed and the count drops', async ({ page }) => {
  await ready(page, '/actions?view=overdue');
  const before = Number(await page.getByTestId('actions-overdue').innerText());
  expect(before).toBeGreaterThan(0);
  const row = page.getByTestId('actions-table').locator('tbody tr').first();
  await row.getByRole('combobox', { name: /^Status of/ }).selectOption('done');
  await expect(page.getByTestId('actions-overdue')).toHaveText(String(before - 1));

  await page.getByRole('button', { name: 'Open', exact: true }).click();
  const open = page.getByTestId('actions-table').locator('tbody tr').first();
  await open.getByRole('combobox', { name: /^Status of/ }).selectOption('wont-do');
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: "Close as won't do" }).click();
  await expect(page.locator('.toasts')).toContainText(/reason/i);
  await dlg.getByLabel('Reason (kept on the record)').fill('Superseded by the network refresh project.');
  await dlg.getByRole('button', { name: "Close as won't do" }).click();
  await expect(dlg).toBeHidden();
});

test('two tabs stay in sync and see each other', async ({ context }) => {
  const a = await context.newPage();
  const b = await context.newPage();
  const RANSOMWARE = await idOf(a, RANSOMWARE_TITLE);
  await ready(a, `/incidents/${RANSOMWARE}`);
  await ready(b, `/incidents/${RANSOMWARE}`);
  await b.getByRole('radio', { name: 'SCRIBE' }).click();
  await expect(a.getByTestId('presence')).toContainText('2 tabs live');
  await expect(a.getByTestId('presence')).toContainText(`SCRIBE in ${RANSOMWARE}`);

  await b.getByLabel('Add to the timeline').fill('Insurer assigned breach coach; call at 22:30');
  await b.keyboard.press('Enter');
  await expect(a.getByTestId('timeline').locator('li').first()).toContainText(
    'Insurer assigned breach coach',
  );
  await expect(a.getByTestId('timeline').locator('li').first()).toContainText('Imani Brooks, SCRIBE');

  await a.getByRole('button', { name: 'Mark mitigated' }).click();
  await expect(b.locator('.stepper .now')).toHaveText('Mitigated');
  await b.close();
  await a.close();
});

test('phone width: no sideways scroll and the menu opens', async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  const RANSOMWARE = await idOf(page, RANSOMWARE_TITLE);
  for (const path of [
    '/',
    `/incidents/${RANSOMWARE}`,
    `/incidents/${RANSOMWARE}?tab=breach`,
    '/declare',
    '/incidents',
    '/breach',
    '/actions',
    '/metrics',
    '/playbooks',
  ]) {
    await ready(page, path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow, `${path} scrolls sideways`).toBe(false);
  }
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await page.getByRole('button', { name: 'Menu' }).click();
  for (const link of await page.getByRole('navigation', { name: 'Main' }).getByRole('link').all()) {
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Incidents' }).click();
  const register = page.getByRole('list', { name: 'Incident register' });
  await expect(register).toBeVisible();
  await expect(page.locator('.rl-incidents-table')).toBeHidden();
  const entry = register.getByRole('listitem').first();
  await expect(entry.getByRole('link')).toBeVisible();
  for (const field of ['Detected', 'HIPAA', 'Acknowledge', 'Resolve', 'Postmortem']) {
    await expect(entry.getByText(field, { exact: true })).toBeVisible();
  }
  expect((await entry.getByRole('link').boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Breach clock' }).click();
  await expect(page.locator('main h1')).toHaveText('HIPAA breach clock');
  await ctx.close();
});

test('production CSP and headers are served with no violations or console errors', async ({ page }) => {
  const RANSOMWARE = await idOf(page, RANSOMWARE_TITLE);
  const PHISHING = await idOf(page, PHISHING_TITLE);
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  const res = await page.goto('/');
  const h = res!.headers();
  expect(h['content-security-policy']).toContain("script-src 'self'");
  expect(h['content-security-policy']).toContain("style-src 'self'");
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['content-security-policy']).not.toContain('unsafe-inline');
  expect(h['content-security-policy']).not.toContain('unsafe-eval');
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['x-frame-options']).toBe('DENY');
  expect(h['referrer-policy']).toBe('no-referrer');
  expect(h['permissions-policy']).toContain('camera=()');

  for (const path of [
    '/',
    '/declare',
    '/incidents',
    `/incidents/${RANSOMWARE}`,
    `/incidents/${RANSOMWARE}?tab=runbook`,
    `/incidents/${RANSOMWARE}?tab=updates`,
    `/incidents/${RANSOMWARE}?tab=breach`,
    `/incidents/${PHISHING}?tab=postmortem`,
    '/breach',
    '/actions',
    '/metrics',
    '/playbooks',
    '/no-such-page',
  ]) {
    await ready(page, path);
  }
  expect(problems).toEqual([]);
});

test('site theatre and replay work with the keyboard', async ({ page }) => {
  await ready(page);
  const roles = page.getByRole('radiogroup', { name: 'Acting as' });
  const initial = roles.getByRole('radio', { checked: true });
  await initial.focus();
  await page.keyboard.press('ArrowRight');
  await expect(roles.getByRole('radio', { checked: true })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(initial).toBeFocused();
  await page.getByRole('button', { name: 'Directory' }).click();
  await page.getByRole('button', { name: /Asheville/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.rl-site-selected')).toContainText('Asheville');
  await page.getByRole('button', { name: /^Roanoke ROA/ }).click();
  await page.getByRole('button', { name: 'Replay', exact: true }).click();
  const scrubber = page.getByRole('slider', { name: 'Replay recorded events' });
  await scrubber.focus();
  await page.keyboard.press('Home');
  await expect(page.locator('.rl-replay-top')).toContainText('Replay event 1 /');
  await page.getByRole('button', { name: 'Live', exact: true }).click();
  await expect(page.locator('.rl-replay-top')).toContainText('Latest recorded event');
});

test('archive search stays stable while typing, persists in the URL and preserves focus', async ({
  page,
}) => {
  await ready(page, '/incidents');
  const search = page.getByRole('textbox', { name: 'Search' });
  await search.pressSequentially('Ransomware', { delay: 45 });
  await expect(search).toHaveValue('Ransomware');
  await expect(page.getByTestId('incident-count')).toHaveText('2 shown');
  await expect(search).toBeFocused();
  await expect(page).toHaveURL(/q=Ransomware/);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Search' })).toHaveValue('Ransomware');
  await expect(page.getByTestId('incident-count')).toHaveText('2 shown');
});

test('room workstreams fit a phone and a wide display and support keyboard selection', async ({
  browser,
}) => {
  for (const viewport of [
    { width: 375, height: 667 },
    { width: 2560, height: 1440 },
  ]) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const id = await idOf(page, RANSOMWARE_TITLE);
    await ready(page, `/incidents/${id}`);
    const roomTabs = page.getByRole('tablist', { name: 'Incident room' });
    const timeline = roomTabs.getByRole('tab', { name: /Timeline/ });
    await timeline.focus();
    await page.keyboard.press('ArrowRight');
    await expect(roomTabs.getByRole('tab', { name: /Runbook/ })).toBeFocused();
    await expect(roomTabs.getByRole('tab', { name: /Runbook/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel')).toBeVisible();
    for (const button of await roomTabs.getByRole('tab').all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    const dimensions = await page.evaluate(() => {
      const tabs = document.querySelector('.tabs')!;
      const stages = Array.from(document.querySelectorAll('.roomhead .stepper li'));
      const stageLabelsFit = stages.every((stage) => {
        const range = document.createRange();
        range.selectNodeContents(stage);
        return (
          range.getClientRects().length === 1 && range.getBoundingClientRect().width <= stage.clientWidth
        );
      });
      return {
        pageFits: document.documentElement.scrollWidth <= innerWidth,
        tabsFit: tabs.scrollWidth <= tabs.clientWidth + 1,
        stageLabelsFit,
      };
    });
    expect(dimensions).toEqual({ pageFits: true, tabsFit: true, stageLabelsFit: true });
    await context.close();
  }
});

test('print media exposes the report and hides operational navigation', async ({ page }) => {
  const PHISHING = await idOf(page, PHISHING_TITLE);
  await ready(page, `/incidents/${PHISHING}?tab=breach`);
  await expect(page.getByTestId('verdict')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('verdict')).toBeVisible();
  await expect(page.locator('.top')).toBeHidden();
  await expect(page.locator('.tabs')).toBeHidden();
  await expect(page.locator('.relay-app')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('.relay-app')).toHaveCSS('color', 'rgb(17, 17, 17)');
  const pdf = await page.pdf({ format: 'A4', printBackground: false });
  expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  expect(pdf.byteLength).toBeGreaterThan(1000);
  await page.emulateMedia({ media: 'screen' });
  await expect(page.getByRole('tablist')).toBeVisible();
});

test('accessible clocks, landmarks and narrow metric records retain their data', async ({ browser }) => {
  for (const viewport of [
    { width: 375, height: 812 },
    { width: 1440, height: 900 },
  ]) {
    const context = await browser.newContext({
      viewport,
      ...(viewport.width === 375 ? { isMobile: true, hasTouch: true } : {}),
    });
    const page = await context.newPage();
    await ready(page, '/metrics');
    await expect(page.getByRole('region', { name: 'Active incidents' })).toBeVisible();
    const liveClock = page.locator('.liveclock-time');
    await expect(liveClock).not.toHaveAttribute('aria-label', /./);
    await expect(liveClock.locator('.sr-only')).toHaveText(/\d{2}:\d{2}:\d{2}/);
    const cards = page.getByRole('list', { name: 'Severity metrics' });
    const table = page.locator('.rl-metric-table').first();
    if (viewport.width === 375) {
      await expect(cards).toBeVisible();
      for (const series of await page.locator('.rl-month-series').all()) {
        await expect(series).toBeVisible();
        await expect(series.getByRole('listitem')).toHaveCount(12);
        expect(await series.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
      await expect(cards.getByRole('listitem')).toHaveCount(4);
      await expect(cards.getByText('Mean acknowledge').first()).toBeVisible();
      await expect(cards.getByText('Mean resolve').first()).toBeVisible();
      await expect(table).toBeHidden();
      expect(await cards.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    } else {
      await expect(cards).toBeHidden();
      await expect(table.getByRole('table')).toBeVisible();
      expect(
        await page.locator('section[aria-labelledby="type-h"] th[scope="col"]').allTextContents(),
      ).not.toContain('');
    }
    const phish = await idOf(page, PHISHING_TITLE);
    await ready(page, `/incidents/${phish}?tab=postmortem`);
    const timeline = page.getByRole('list', { name: 'Key timeline' });
    if (viewport.width === 375) {
      await expect(timeline).toBeVisible();
      expect(await timeline.getByRole('listitem').count()).toBeGreaterThan(0);
      expect(await timeline.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    } else {
      await expect(timeline).toBeHidden();
      await expect(page.getByRole('region', { name: 'Incident timeline table' })).toBeVisible();
    }
    if (viewport.width === 375) {
      for (const route of ['/actions', '/breach', `/incidents/${phish}?tab=postmortem`]) {
        await ready(page, route);
        for (const wrap of await page.locator('.rl-record-wrap:visible').all()) {
          expect(await wrap.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
          const primary = wrap.locator('tbody tr .rl-record-primary').first();
          await expect(primary).toBeVisible();
        }
        for (const overdue of await page.locator('.rl-record-table tbody tr.is-overdue:visible').all()) {
          await expect(overdue.locator('td').first()).toHaveCSS('box-shadow', 'none');
          await expect(overdue).toHaveCSS('border-left-width', '3px');
        }
        for (const select of await page.locator('.rl-record-table tbody select:visible').all()) {
          expect((await select.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await context.close();
  }
});

test('embedded and tablet viewports keep the ticker and archive within the page', async ({ browser }) => {
  for (const width of [635, 768, 1024]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await ready(page, '/incidents');
    await page.evaluate(() => document.fonts.ready);
    const ticker = page.getByRole('region', { name: 'Active incidents' });
    await expect(ticker.getByRole('link')).toHaveCount(2);
    for (const link of await ticker.getByRole('link').all()) {
      const box = (await link.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    const title = page.locator('a.rl-archive-title:visible').first();
    await expect(title).toBeVisible();
    expect((await title.boundingBox())!.width).toBeGreaterThan(300);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    ).toBe(true);
    await context.close();
  }
});
