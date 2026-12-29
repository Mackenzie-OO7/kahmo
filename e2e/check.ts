import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { findLeaks } from '@kahmo/disguise';
import { FRIENDS, ME } from './ledger.ts';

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

/** The three things every page has to pass: nothing real shows, anyone can use it, and it fits. */
export async function checkPage(
  page: Page,
  where: string,
  alsoHide: readonly string[] = [],
): Promise<void> {
  expect
    .soft(findLeaks(await everythingShown(page), [ME, ...FRIENDS, ...alsoHide]), `${where} leaks`)
    .toEqual([]);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  const found = violations.map(
    (v) =>
      `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary}`).join(' | ')}`,
  );
  expect.soft(found, `${where} accessibility`).toEqual([]);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect.soft(wide, `${where} scrolls sideways`).toBeLessThanOrEqual(0);
}

/** Whatever sticks out of the screen on either side. */
export const cutOff = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('button, input, select, h1, h2, b, label, p')]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 1 && (r.right > innerWidth + 1 || r.left < -1);
      })
      .map((e) => `${e.tagName} ${e.textContent.slice(0, 30)}`),
  );
