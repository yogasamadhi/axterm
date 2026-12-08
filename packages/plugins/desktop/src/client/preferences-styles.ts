export { cssText } from './preferences.css';
export const cx = (value: string) =>
  value
    .split(/\s+/u)
    .map((name) => `${name} ax-desktop-preferences-${name}`)
    .join(' ');
