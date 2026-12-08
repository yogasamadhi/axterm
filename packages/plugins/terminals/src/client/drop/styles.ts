export { cssText } from './drop.css';
export const cx = (value: string) =>
  value
    .split(/\s+/u)
    .map((name) => `${name} ax-terminals-drop-${name}`)
    .join(' ');
