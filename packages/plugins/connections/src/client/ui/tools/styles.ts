import { cssText } from './tools.css';
export { cssText };
export const cx = (value: string) =>
  value
    .split(/\s+/u)
    .filter(Boolean)
    .map((name) => name + ' ' + `ax-connections-tools-${name}`)
    .join(' ');
