import { cssText } from './remote-desktop.css';
export { cssText };
export const cx = (value: string) =>
  value
    .split(/\s+/u)
    .filter(Boolean)
    .map((name) => name + ' ' + `ax-remote-desktop-${name}`)
    .join(' ');
