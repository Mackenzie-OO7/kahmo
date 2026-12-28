import type { CSSProperties } from 'react';
import { contrast, type Skin } from '@kahmo/disguise';

/** A theme's colours and shapes, for whatever part of the page should wear it. */
export function clothes(skin: Skin) {
  const { colours, fonts, corners, stock, pictures } = skin;
  const style: Record<string, string> = {
    // Every picture was turned into a data address by the checks, so it can't break out of url().
    '--trim': `url("${pictures.trim}")`,
    'color-scheme':
      contrast(colours.page, '#ffffff') > contrast(colours.page, '#000000') ? 'dark' : 'light',
  };
  for (const [name, value] of Object.entries(colours))
    style[`--${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`] = value;
  return { style, data: { fonts, corners, stock } };
}

/** The same, for a part of the page drawn by React. */
export function wear(skin: Skin) {
  const { style, data } = clothes(skin);
  const { 'color-scheme': colorScheme, ...rest } = style;
  return {
    style: { ...rest, colorScheme } as CSSProperties,
    'data-fonts': data.fonts,
    'data-corners': data.corners,
    'data-stock': data.stock,
  };
}

let worn: string[] = [];

/** Dresses the whole page, and takes off whatever a saved theme left on it before. */
export function putOn(skin: Skin | null, theme: string): void {
  const page = document.documentElement;
  for (const name of worn) page.style.removeProperty(name);
  worn = [];
  for (const name of ['fonts', 'corners', 'stock']) delete page.dataset[name];
  page.dataset['scene'] = skin ? 'skin' : theme;
  if (!skin) return;
  const { style, data } = clothes(skin);
  for (const [name, value] of Object.entries(style)) page.style.setProperty(name, value);
  worn = Object.keys(style);
  Object.assign(page.dataset, data);
}
