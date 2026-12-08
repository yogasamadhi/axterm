import { cssText } from './widgets.css';
export { cssText };
export const cx = (value: string) =>
  value
    .split(/\s+/u)
    .filter(Boolean)
    .map((name) => name + ' ' + `ax-automation-widgets-${name}`)
    .join(' ');
