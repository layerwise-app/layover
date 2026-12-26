import { config, type ColorSet } from '~/config';

const kebab = (key: string) =>
  key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

const colors = (set: ColorSet) =>
  Object.entries(set)
    .map(([key, value]) => `--${kebab(key)}:${value}`)
    .join(';');

/** The config's colors and fonts as CSS variables, written into every page. */
export const themeCss = `:root{${colors(config.colors.day)};--display:${config.fonts.display};--text:${config.fonts.text}}.dark{${colors(config.colors.night)}}`;
