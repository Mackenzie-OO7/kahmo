import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { findLeaks } from '@kahmo/disguise';
import { enter, FRIENDS, LIBRARY, ME, PIN, standIn } from './ledger.ts';

/** Every theme in the marketplace has to pass the same checks as the two that come with the app. */
const SCENES = ['timber', 'sea', ...LIBRARY] as const;
const nav = (page: Page, index: number) =>
  page.getByRole('navigation').getByRole('button').nth(index).click();

/** Everything a person, a screen reader or a glance at the tab could pick up. */
async function everythingShown(page: Page): Promise<string> {
  const seen = await page.evaluate(() => {
    const words = [document.title, location.href];
    for (const element of document.body.querySelectorAll('*')) {
      for (const name of [
        'aria-label',
        'title',
        'alt',
        'placeholder',
        'aria-description',
        'data-name',
        'id',
        'name',
      ])
        words.push(element.getAttribute(name) ?? '');
      if (
        element instanceof HTMLInputElement &&
        element.type === 'text' &&
        !element.classList.contains('hidden-text')
      )
        words.push(element.value);
    }
    return [document.body.innerText, document.body.textContent, ...words].join('\n');
  });
  return seen;
}

for (const scene of SCENES) {
  test(`${scene}: nothing real shows on any page, and every page is accessible`, async ({
    page,
    context,
  }) => {
    // It scans every page, which takes most of a minute on a busy computer.
    test.slow();
    const problems: string[] = [];
    page.on('console', (message) => {
      if (/Content Security|Refused|violat/i.test(message.text())) problems.push(message.text());
      const leaks = findLeaks(message.text().replace(/https?:\S+/g, ''), [ME, ...FRIENDS]);
      if (leaks.length > 0 && !message.text().includes('Failed to load'))
        problems.push(message.text());
    });
    page.on('pageerror', (error) => problems.push(String(error)));
    await standIn(context);
    await enter(page, scene);

    const check = async (where: string) => {
      expect
        .soft(findLeaks(await everythingShown(page), [ME, ...FRIENDS]), `${scene} ${where} leaks`)
        .toEqual([]);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      const found = violations.map(
        (v) =>
          `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary}`).join(' | ')}`,
      );
      expect.soft(found, `${scene} ${where} accessibility`).toEqual([]);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect.soft(wide, `${scene} ${where} scrolls sideways`).toBeLessThanOrEqual(0);
    };
    await check('home');
    await page.locator('.keep').first().click();
    await check('someone was saved from the history');
    await nav(page, 2);
    await page.locator('.practice button').waitFor();
    await check('people, with someone to practise on');
    await page.locator('input.hidden-text').fill(FRIENDS[0]);
    await page.locator('form.add .main').click();
    await expect(page.locator('input.hidden-text')).toHaveValue('');
    await page.locator('.people summary').first().click();
    await check('people');
    await nav(page, 3);
    await check('settings');
    await page.getByRole('button', { name: 'Marketplace' }).click();
    await page
      .locator('.offer')
      .nth(LIBRARY.length - 1)
      .waitFor();
    await check('marketplace');
    await nav(page, 0);
    await page.locator('.signs button').nth(1).click();
    await check('receive');
    await nav(page, 0);
    await page.locator('.manage').click();
    await page.locator('.stores summary').nth(3).click();
    await check('tokens');
    await page.locator('form.add input').first().fill('AQUA');
    await page.locator('form.add input').last().fill(FRIENDS[0]);
    await page.locator('form.add .main').click();
    await page.locator('.first').waitFor();
    await check('a token was found');
    await nav(page, 0);
    await page.locator('.signs button').first().click();
    await page.locator('form .main').click();
    await check('send with mistakes');
    await page.locator('select').selectOption({ index: 1 });
    await page.locator('.quantity').fill('20');
    await page.locator('input:not([type=radio])').last().fill('rent');
    await page.locator('form .main').click();
    await page.locator('.first').waitFor();
    await check('review');
    await page.getByRole('button', { name: 'Look underneath' }).first().click();
    await check('the question before looking');
    await page.locator('dialog input').fill(PIN);
    await page.locator('dialog .main').click();
    // Now, and only now, the whole address shows.
    await expect(page.locator('.address')).toHaveText(
      new RegExp(FRIENDS[0].match(/.{4}/g)!.join('\\s*')),
    );
    await page.locator('.first .main').click();
    await page.locator('.code input').waitFor();
    await check('after the address was checked');
    await page.locator('.code input').fill(PIN);
    await page.locator('.code .main').click();
    await page.locator('.journey.arrived').waitFor();
    await check('sent');
    await page.locator('.tools button').last().click();
    await page.locator('.gate').waitFor();
    await check('locked');
    expect(problems).toEqual([]);
  });

  for (const [width, size] of [
    [320, '112.5%'],
    [640, '225%'],
    // Between a phone and a desktop.
    [430, '112.5%'],
    [600, '112.5%'],
    [768, '112.5%'],
    [900, '112.5%'],
    [1024, '112.5%'],
  ] as const)
    test(`${scene}: nothing is cut off at ${width} pixels, text at ${size}`, async ({
      page,
      context,
    }) => {
      await standIn(context);
      await enter(page, scene);
      await page.setViewportSize({ width, height: 640 });
      await page.evaluate((value) => void (document.documentElement.style.fontSize = value), size);
      for (const index of [0, 2, 3, 'tokens', 'marketplace'] as const) {
        await nav(page, index === 'tokens' ? 0 : index === 'marketplace' ? 3 : index);
        if (index === 'marketplace') {
          await page.getByRole('button', { name: 'Marketplace' }).click();
          await page.locator('.offer').first().waitFor();
        }
        if (index === 'tokens') {
          await page.locator('.manage').click();
          for (const one of await page.locator('.stores summary').all()) await one.click();
        }
        const out = await page.evaluate(() =>
          [...document.querySelectorAll('button, input, select, h1, h2, b, label, p')]
            .filter((e) => {
              const r = e.getBoundingClientRect();
              return r.width > 1 && (r.right > innerWidth + 1 || r.left < -1);
            })
            .map((e) => `${e.tagName} ${e.textContent.slice(0, 30)}`),
        );
        expect.soft(out, `${scene} ${width}px page ${index}`).toEqual([]);
        expect
          .soft(
            await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
            `${scene} ${width}px page ${index}`,
          )
          .toBeLessThanOrEqual(0);
      }
    });
}

test('everything can be done with a keyboard, and the focus always shows', async ({
  page,
  context,
}) => {
  test.skip(test.info().project.name === 'phone');
  await standIn(context);
  await enter(page);
  await page.keyboard.press('Home');
  const press = async (name: string | RegExp) => {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      const button = page.locator(':focus');
      const text = ((await button.count()) ? await button.innerText().catch(() => '') : '').trim();
      if (typeof name === 'string' ? text === name : name.test(text)) {
        expect(await button.evaluate((e) => getComputedStyle(e).outlineStyle)).toBe('solid');
        const hidden = await button.evaluate((e) => {
          const r = e.getBoundingClientRect();
          const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return !(top && (e.contains(top) || top.contains(e)));
        });
        expect(hidden, `${text} is covered`).toBe(false);
        return page.keyboard.press('Enter');
      }
    }
    throw new Error(`no way to reach ${String(name)}`);
  };
  await press('Look underneath');
  await expect(page.locator('dialog input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(page.locator('.tools button').first()).toBeFocused();
  await press('Look underneath');
  await page.keyboard.type(PIN);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Real details are showing.')).toBeVisible();
  await expect(page.locator('.stock')).toContainText('USDC');
  await press('Cover it up');
  await expect(page.locator('.stock')).not.toContainText('USDC');
});

test('real details go away by themselves, and when the page is left', async ({ page, context }) => {
  await standIn(context);
  await enter(page);
  const look = async () => {
    await page.getByRole('button', { name: 'Look underneath' }).first().click();
    await page.locator('dialog input').fill(PIN);
    await page.locator('dialog .main').click();
    await expect(page.locator('.stock')).toContainText('USDC');
  };
  await look();
  await expect(page.locator('.stock')).not.toContainText('USDC', { timeout: 12_000 });
  await look();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('.stock')).not.toContainText('USDC');
});

test('no movement for people who asked for none', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await standIn(context);
  await enter(page);
  const moving = await page.evaluate(() => document.getAnimations().length);
  expect(moving).toBe(0);
});
