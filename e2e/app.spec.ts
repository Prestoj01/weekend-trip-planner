import { expect, forecastFixture, test } from './fixtures';

test('creates a trip from a destination search', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Your next weekend, planned on one ticket');
  await page.getByRole('combobox').fill('Ashe');
  await page.getByRole('option', { name: /Asheville/ }).click();
  await page.getByRole('button', { name: 'Start planning' }).click();

  await expect(page).toHaveURL(/#\/trip\//);
  await expect(page.getByRole('textbox', { name: 'Trip name' })).toHaveValue('Weekend in Asheville');
  await expect(page.getByRole('heading', { name: 'Weather in Asheville' })).toBeVisible();
  await expect(page.getByText(/Nothing planned yet/).first()).toBeVisible();
});

test('explains why the trip dates are invalid', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('combobox').fill('Ashe');
  await page.getByRole('option', { name: /Asheville/ }).click();
  const start = await page.getByLabel('Leave').inputValue();
  const [y, m, d] = start.split('-').map(Number);
  const dayBefore = new Date(y, m - 1, d - 1);
  const iso = `${dayBefore.getFullYear()}-${String(dayBefore.getMonth() + 1).padStart(2, '0')}-${String(dayBefore.getDate()).padStart(2, '0')}`;
  await page.getByLabel('Return').fill(iso);
  await expect(page.getByText('The trip ends before it starts.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start planning' })).toBeDisabled();
});

test('each page has its own tab title', async ({ page }) => {
  await page.goto('./');
  await expect(page).toHaveTitle('Friday Ticket — Weekend Trip Planner');
  await page.getByRole('link', { name: /Compare destinations/ }).click();
  await expect(page).toHaveTitle('Compare destinations — Friday Ticket');
  await page.goto('./#/trip/missing');
  await expect(page).toHaveTitle('Trip not found — Friday Ticket');
  await page.goto('./');
  await page.getByRole('button', { name: /sample trip/i }).click();
  await expect(page).toHaveTitle('Blue Ridge Getaway — Friday Ticket');
  await page.getByRole('textbox', { name: 'Trip name' }).fill('Mountain weekend');
  await expect(page).toHaveTitle('Mountain weekend — Friday Ticket');
});

test('asks to pick a destination from the list when one is only typed', async ({ page }) => {
  await page.goto('./');
  const hint = page.getByText('Pick a place from the suggestions to start planning.');
  await expect(hint).toBeHidden();
  await page.getByRole('combobox').fill('Ashe');
  await expect(hint).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start planning' })).toBeDisabled();
  await page.getByRole('option', { name: /Asheville/ }).click();
  await expect(hint).toBeHidden();
  await expect(page.getByRole('button', { name: 'Start planning' })).toBeEnabled();
});

test('the return date picker stops at the longest allowed trip', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Leave').fill('2027-03-05');
  // 7 days at most: Friday 5 March through Thursday 11 March.
  await expect(page.getByLabel('Return')).toHaveAttribute('max', '2027-03-11');
  await expect(page.getByLabel('Return')).toHaveAttribute('min', '2027-03-05');
});

test('the form heading stays readable while the leave date is cleared', async ({ page }) => {
  await page.goto('./');
  const heading = page.locator('.new-trip h2');
  await expect(heading).toContainText('Plan a trip for');
  await page.getByLabel('Leave').fill('');
  await expect(heading).toHaveText('Plan a trip');
  await expect(page.getByText('Pick both dates.')).toBeVisible();
});

test('plans a weekend automatically, with undo', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('combobox').fill('Ashe');
  await page.getByRole('option', { name: /Asheville/ }).click();
  await page.getByRole('button', { name: 'Start planning' }).click();
  await expect(page.locator('.activity')).toHaveCount(0);

  await page.getByRole('button', { name: 'Plan my weekend' }).click();
  await expect(page.locator('.toast')).toContainText(/Added \d+ stops/);
  const count = await page.locator('.activity').count();
  expect(count).toBeGreaterThanOrEqual(6);
  await expect(page.locator('.day').first().getByText('2:30 PM')).toBeVisible();
  await expect(page.getByText(/Dinner at /).first()).toBeVisible();

  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.activity')).toHaveCount(0);
});

test('a hand-edited share link with bad data still renders', async ({ page }) => {
  const lz = (await import('lz-string')).default;
  const trip = {
    id: 'x',
    name: 'Odd Link',
    destination: { name: 'Asheville', lat: 35.6, lon: -82.55 },
    startDate: '2026-12-04',
    endDate: '2026-12-06',
    travelers: 2,
    packing: [],
    createdAt: 0,
    updatedAt: 0,
    activities: [{ id: 'a', date: '2026-12-04', title: 'Mystery stop', category: 'zzz', time: 'noon' }],
  };
  await page.goto(`./#/share/${lz.compressToEncodedURIComponent(JSON.stringify(trip))}`);
  await expect(page.getByText('Mystery stop')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('compares destinations by weekend weather and drive time', async ({ page }) => {
  // Same mild forecast everywhere except stormy Savannah, so drive time decides the rest.
  await page.unroute('https://api.open-meteo.com/**');
  await page.route('https://api.open-meteo.com/**', (r) => {
    const lat = Number(new URL(r.request().url()).searchParams.get('latitude'));
    const f = forecastFixture();
    f.daily.weather_code = f.daily.weather_code.map(() => (Math.abs(lat - 32.08) < 0.05 ? 95 : 1));
    f.daily.temperature_2m_max = f.daily.temperature_2m_max.map(() => 22);
    return r.fulfill({ json: f });
  });
  await page.goto('./');
  await page.getByRole('link', { name: /Compare destinations/ }).click();
  await expect(page.getByRole('heading', { name: 'Where should I go this weekend?' })).toBeVisible();
  await page.getByRole('button', { name: /Try an example/ }).click();

  const cards = page.locator('.ranked-card');
  await expect(cards).toHaveCount(4);
  await expect(cards.first().getByRole('heading')).toHaveText('Chattanooga');
  await expect(cards.last().getByRole('heading')).toHaveText('Savannah');
  await expect(cards.first()).toContainText(/drive/);
  await expect(page.locator('.compare-results').getByRole('status')).toHaveText(
    'Ranked 4 places. Best bet: Chattanooga.',
  );

  await cards.first().getByRole('button', { name: 'Plan this trip' }).click();
  await expect(page.getByRole('textbox', { name: 'Trip name' })).toHaveValue('Weekend in Chattanooga');
});

test('compare page offers to retry when every forecast fails', async ({ page }) => {
  let fail = true;
  await page.unroute('https://api.open-meteo.com/**');
  await page.route('https://api.open-meteo.com/**', (r) =>
    fail ? r.fulfill({ status: 503, body: 'busy' }) : r.fulfill({ json: forecastFixture() }),
  );
  await page.goto('./#/compare');
  await page.getByRole('button', { name: /Try an example/ }).click();
  const results = page.locator('.compare-results');
  await expect(results.getByText("Couldn't load forecasts right now.")).toBeVisible();

  fail = false;
  await results.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.ranked-card')).toHaveCount(4);
  await expect(results.getByText("Couldn't load forecasts right now.")).toBeHidden();
});

test('compare page drops the error once every place is removed', async ({ page }) => {
  await page.unroute('https://api.open-meteo.com/**');
  await page.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: 'busy' }));
  await page.goto('./#/compare');
  await page.getByRole('button', { name: /Try an example/ }).click();
  await expect(page.getByText("Couldn't load forecasts right now.")).toBeVisible();
  const removeButtons = page.getByRole('button', { name: /^Remove / });
  for (let left = await removeButtons.count(); left > 0; left--) {
    await removeButtons.first().click();
    await expect(removeButtons).toHaveCount(left - 1);
  }
  await expect(page.getByText("Couldn't load forecasts right now.")).toBeHidden();
});

test('compare page says why a place was not added', async ({ page }) => {
  await page.goto('./#/compare');
  const add = page.getByLabel(/Places to compare/);
  await add.fill('Ashe');
  await page.getByRole('option', { name: /Asheville/ }).click();
  await expect(page.getByRole('button', { name: 'Remove Asheville' })).toBeVisible();

  await add.fill('Ashe');
  await page.getByRole('option', { name: /Asheville/ }).click();
  await expect(page.getByText('Asheville is already on the list.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(1);

  await page.getByRole('button', { name: 'Remove Asheville' }).click();
  await expect(page.getByText('Asheville is already on the list.')).toBeHidden();
});

test('compare page explains the five-place limit', async ({ page }) => {
  await page.goto('./#/compare');
  await page.getByRole('button', { name: /Try an example/ }).click();
  await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(4);
  await page.getByLabel(/Places to compare/).fill('Ashe');
  await page.getByRole('option', { name: /Ashville/ }).click();
  await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(5);
  await expect(page.getByText(/That's the most you can compare at once/)).toBeVisible();
  await expect(page.getByLabel(/Places to compare/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Remove Ashville' }).click();
  await expect(page.getByText(/That's the most you can compare at once/)).toBeHidden();
  await expect(page.getByLabel(/Places to compare/)).toBeVisible();
});

test.describe('sample trip', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: /sample trip/i }).click();
    await expect(page.getByRole('textbox', { name: 'Trip name' })).toHaveValue('Blue Ridge Getaway');
  });

  test('adds and edits an activity', async ({ page }) => {
    const friday = page.locator('.day').first();
    await friday.getByRole('button', { name: '+ Add activity' }).click();
    await friday.getByRole('textbox', { name: 'Activity' }).fill('Sunset at Mount Pisgah');
    await friday.getByLabel('Time').fill('18:15');
    await friday.getByRole('spinbutton', { name: 'Cost' }).fill('12');
    await friday.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(friday.getByText('Sunset at Mount Pisgah')).toBeVisible();

    await friday.getByRole('button', { name: 'Edit Sunset at Mount Pisgah' }).click();
    await friday.getByRole('textbox', { name: 'Activity' }).fill('Sunset picnic');
    await friday.getByRole('button', { name: 'Save' }).click();
    await expect(friday.getByText('Sunset picnic')).toBeVisible();
    await expect(page.getByText('$697')).toBeVisible(); // 685 + 12
  });

  test('won\'t add an activity with a blank name or an out-of-range cost', async ({ page }) => {
    const friday = page.locator('.day').first();
    const before = await friday.locator('.activity').count();
    await friday.getByRole('button', { name: '+ Add activity' }).click();
    const title = friday.getByRole('textbox', { name: 'Activity' });
    await title.fill('   ');
    await friday.getByRole('button', { name: 'Add', exact: true }).click();
    expect(await title.evaluate((el: HTMLInputElement) => el.validationMessage)).toBe('Give this activity a name.');
    await expect(friday.locator('.activity')).toHaveCount(before);

    await title.fill('Fancy dinner');
    const cost = friday.getByRole('spinbutton', { name: 'Cost' });
    await cost.fill('2500000');
    await friday.getByRole('button', { name: 'Add', exact: true }).click();
    expect(await cost.evaluate((el: HTMLInputElement) => el.validity.rangeOverflow)).toBe(true);
    await expect(friday.locator('.activity')).toHaveCount(before);

    await cost.fill('80');
    await friday.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(friday.getByText('Fancy dinner')).toBeVisible();
  });

  test('drags a stop to another day', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'mouse drag');
    const handle = page.getByRole('button', { name: 'Move Brewery crawl' });
    await handle.scrollIntoViewIfNeeded();
    const sunday = page.locator('.day').nth(2);
    const from = (await handle.boundingBox())!;
    const to = (await sunday.locator('.day-head').boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y + 20, { steps: 5 });
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 15 });
    await page.mouse.up();
    await expect(sunday.getByText('Brewery crawl')).toBeVisible();
    await expect(page.locator('.day').nth(1).getByText('Brewery crawl')).toHaveCount(0);
  });

  test('moves a stop with the keyboard', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'keyboard');
    const saturday = page.locator('.day').nth(1);
    const handle = saturday.getByRole('button', { name: 'Move Brewery crawl' });
    await handle.scrollIntoViewIfNeeded();
    await handle.focus();
    await page.keyboard.press('Space');
    await expect(page.locator('.activity.is-dragging')).toHaveCount(1);
    // Wait for each move to settle; slower CI machines need it.
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press('ArrowUp');
      await page.waitForTimeout(400);
    }
    await page.keyboard.press('Space');
    await expect(page.locator('.activity.is-dragging')).toHaveCount(0);
    await expect(saturday.locator('.activity strong').first()).toHaveText('Brewery crawl');
    await expect(saturday.locator('.activity').first()).toContainText('9:00 AM');
  });

  test('downloads a ticket image with a QR code', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'download flow');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Ticket image' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('blue-ridge-getaway-ticket.png');
    const path = await file.path();
    const fs = await import('node:fs');
    const png = fs.readFileSync(path);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(1080); // width
    expect(png.readUInt32BE(20)).toBe(1350); // height
    if (process.env.SHOTS_DIR) fs.copyFileSync(path, `${process.env.SHOTS_DIR}/ticket.png`);

    // The QR code must actually scan, and open the trip.
    const { PNG } = await import('pngjs');
    const jsQR = (await import('jsqr')).default;
    const img = PNG.sync.read(png);
    const code = jsQR(new Uint8ClampedArray(img.data), img.width, img.height);
    expect(code?.data).toContain('#/share/');
    await page.goto(code!.data);
    await expect(page.getByRole('heading', { name: 'Blue Ridge Getaway' })).toBeVisible();
    await expect(page.getByText('Biltmore Estate').first()).toBeVisible();
  });

  test('says so when the ticket image can\'t be made', async ({ page }) => {
    // The ticket code is a lazy chunk; losing it (offline, or a deploy replaced it) must not hang the toast.
    await page.route('**/ticketImage-*.js', (route) => route.abort());
    await page.getByRole('button', { name: 'Ticket image' }).click();
    await expect(page.locator('.toast')).toContainText("Couldn't print the ticket");
  });

  test('shows opening hours and warns when a stop is planned while closed', async ({ page }) => {
    const suggestions = page.locator('.suggestions');
    await expect(suggestions.getByText(/Open 11 AM–6 PM Fri/)).toBeVisible();
    await suggestions.getByRole('button', { name: 'Add Asheville Art Museum' }).click();

    const friday = page.locator('.day').first();
    await friday.getByRole('button', { name: 'Edit Asheville Art Museum' }).click();
    await friday.getByLabel('Time').fill('09:00');
    await friday.getByRole('button', { name: 'Save' }).click();
    await expect(friday.getByRole('note')).toHaveText(/Closed at 9:00 AM — opens 11 AM/);

    await friday.getByRole('button', { name: 'Edit Asheville Art Museum' }).click();
    await friday.getByLabel('Time').fill('13:00');
    await friday.getByRole('button', { name: 'Save' }).click();
    await expect(friday.getByRole('note')).toHaveCount(0);
  });

  test('deleting an activity can be undone', async ({ page }) => {
    const friday = page.locator('.day').first();
    await friday.getByRole('button', { name: 'Edit Check in downtown' }).click();
    await friday.getByRole('button', { name: 'Delete' }).click();
    await expect(friday.getByText('Check in downtown')).toHaveCount(0);
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    await expect(friday.getByText('Check in downtown')).toBeVisible();
  });

  test('deleting a trip can be undone', async ({ page }) => {
    await page.getByRole('button', { name: 'Delete' }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByText('Blue Ridge Getaway')).toHaveCount(0);
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    await expect(page).toHaveURL(/#\/trip\//);
    await expect(page.getByRole('textbox', { name: 'Trip name' })).toHaveValue('Blue Ridge Getaway');
  });

  test('switches suggestion tabs with the arrow keys', async ({ page }) => {
    const sights = page.getByRole('tab', { name: 'Sights' });
    await sights.focus();
    await page.keyboard.press('ArrowRight');
    const outdoors = page.getByRole('tab', { name: 'Outdoors' });
    await expect(outdoors).toHaveAttribute('aria-selected', 'true');
    await expect(outdoors).toBeFocused();
    await expect(sights).toHaveAttribute('tabindex', '-1');
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'Food & drink' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(sights).toBeFocused();
    await expect(page.getByRole('tabpanel', { name: 'Sights' })).toBeVisible();
  });

  test('the dates editor works from the keyboard and Escape cancels it', async ({ page }) => {
    const change = page.getByRole('button', { name: 'Change dates' });
    await change.click();
    const start = page.getByLabel('Start date');
    await expect(start).toBeFocused();
    const before = await start.inputValue();
    await start.fill('2030-01-04');
    await page.keyboard.press('Escape');
    await expect(start).toBeHidden();
    await expect(change).toBeFocused();
    await change.click();
    await expect(page.getByLabel('Start date')).toHaveValue(before);
  });

  test('travelers can be cleared and retyped', async ({ page }) => {
    const travelers = page.getByRole('spinbutton', { name: 'Travelers' });
    await travelers.fill('');
    await expect(travelers).toHaveValue('');
    await travelers.pressSequentially('3');
    await expect(travelers).toHaveValue('3');
    await travelers.fill('');
    await travelers.blur();
    await expect(travelers).toHaveValue('3');
    await travelers.fill('50');
    await travelers.blur();
    await expect(travelers).toHaveValue('20');
  });

  test('adds a nearby suggestion to a day', async ({ page }) => {
    const suggestions = page.locator('.suggestions');
    await expect(suggestions.getByText('Asheville Art Museum')).toBeVisible();
    await suggestions.getByRole('button', { name: 'Add Asheville Art Museum' }).click();
    await expect(suggestions.getByRole('button', { name: 'Asheville Art Museum added' })).toBeDisabled();
    await expect(page.locator('.day').first().getByText('Asheville Art Museum')).toBeVisible();
  });

  test('sample trip still has suggestions when every places source is down', async ({ page }) => {
    for (const source of [/overpass/, /wikipedia\.org/, /photon\.komoot\.io/]) {
      await page.unroute(source);
      await page.route(source, (r) => r.fulfill({ status: 503, body: 'down' }));
    }
    await page.getByRole('tab', { name: /Outdoors/ }).click();
    await expect(page.locator('.suggestions').getByText('North Carolina Arboretum')).toBeVisible();
  });

  test('offers to retry when the forecast fails to load', async ({ page }) => {
    let fail = true;
    await page.route('https://api.open-meteo.com/**', (r) =>
      fail ? r.fulfill({ status: 503, body: 'busy' }) : r.fulfill({ json: forecastFixture() }),
    );
    await page.reload();
    const weather = page.locator('section.weather');
    await expect(weather.getByText('Forecast unavailable right now.')).toBeVisible();
    // Screen readers hear one short status line, not every forecast tile.
    await expect(weather.getByRole('status')).toHaveText('Forecast unavailable.');
    fail = false;
    await weather.getByRole('button', { name: 'Try again' }).click();
    await expect(weather.locator('.forecast li').first()).toBeVisible();
    await expect(weather.getByText('Forecast unavailable right now.')).toBeHidden();
    await expect(weather.getByRole('status')).toHaveText(/^Forecast loaded for \d+ days?\.$/);
  });

  test('shows the forecast and celebrates a fully packed bag', async ({ page }) => {
    await expect(page.locator('.forecast li')).toHaveCount(3);
    await expect(page.locator('.forecast li').first().getByTitle('Sunrise')).toContainText('7:02');
    const boxes = page.locator('.checklist input[type=checkbox]');
    const n = await boxes.count();
    for (let i = 0; i < n; i++) await boxes.nth(i).check();
    await expect(page.getByText(`${n}/${n} packed`)).toBeVisible();
    await expect(page.getByText(/All packed/)).toBeVisible();
  });

  test('shows the share link in a dialog when the clipboard is blocked', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'phones use the share sheet');
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.reject(new DOMException('blocked', 'NotAllowedError')) },
      });
    });
    await page.getByRole('button', { name: 'Share' }).click();
    const dialog = page.getByRole('dialog', { name: 'Share your trip' });
    await expect(dialog).toBeVisible();
    const link = dialog.getByRole('textbox', { name: 'Share link' });
    await expect(link).toHaveValue(/#\/share\//);
    await expect(link).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: 'Share' }).click();
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(dialog).toBeHidden();
  });

  test('share link opens a read-only copy that can be saved', async ({ page, context, browserName }, info) => {
    test.skip(info.project.name !== 'desktop' || browserName !== 'chromium', 'clipboard flow is desktop-only');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Share' }).click();
    await expect(page.locator('.toast')).toContainText(/copied/i);
    const url = await page.evaluate(() => navigator.clipboard.readText());
    expect(url).toContain('#/share/');

    await page.goto(url);
    await expect(page.getByText('Someone shared this trip with you.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Blue Ridge Getaway' })).toBeVisible();
    await expect(page.getByRole('button', { name: '+ Add activity' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Save a copy to edit' }).click();
    await expect(page).toHaveURL(/#\/trip\//);
  });
});
