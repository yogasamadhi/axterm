import { cssText } from './transfers.css';
export { cssText };
export const cx = (value: string) =>
  value
    .split(/\s+/u)
    .filter(Boolean)
    .map((name) => `${name} ax-transfers-${name}`)
    .join(' ');
