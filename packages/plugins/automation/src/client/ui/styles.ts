import { cssText } from './automation.css';
export { cssText };
export const cx = (value: string) =>
  value
    .split(/\s+/u)
    .filter(Boolean)
    .map((name) => name + ' ' + `ax-automation-${name}`)
    .join(' ');
