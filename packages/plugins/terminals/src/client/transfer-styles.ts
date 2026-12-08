import { cssText } from './transfer.css';
export { cssText };
export const transferCx = (value: string) =>
  value
    .split(/\s+/u)
    .filter(Boolean)
    .map((name) => `${name} ax-terminals-transfer-${name}`)
    .join(' ');
