import * as React from 'react';

export const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

function assignRef<T>(ref: React.Ref<T> | undefined, element: T | null): (() => void) | undefined {
  if (typeof ref === 'function') {
    const cleanup = ref(element);
    return typeof cleanup === 'function' ? cleanup : undefined;
  }
  if (ref) ref.current = element;
  return undefined;
}

export function bindControlRef<T>(
  local: { current: T | null },
  ref: React.Ref<T> | undefined,
  element: T | null,
): (() => void) | undefined {
  local.current = element;
  const cleanup = assignRef(ref, element);
  if (cleanup)
    return () => {
      local.current = null;
      cleanup();
    };
  return undefined;
}

export function ControlElement<T extends HTMLElement, P extends React.HTMLAttributes<T>>({
  tag,
  asChild,
  elementProps: props,
  ref,
}: {
  tag: string;
  asChild: boolean | undefined;
  elementProps: P;
  ref?: React.Ref<T> | undefined;
}): React.ReactElement {
  if (!asChild) return React.createElement(tag, { ...props, ref });
  const child = React.Children.only(props.children) as React.ReactElement<
    P & React.RefAttributes<T>
  >;
  const childRef = child.props.ref;
  const { children: _children, ...outer } = props;
  const merged = {
    ...outer,
    ...child.props,
    className: cx(outer.className, child.props.className),
    style: { ...outer.style, ...child.props.style },
    ref:
      ref && childRef
        ? (element: T | null) => {
            const childCleanup = assignRef(childRef, element);
            const outerCleanup = assignRef(ref, element);
            if (childCleanup || outerCleanup)
              return () => {
                if (childCleanup) childCleanup();
                else assignRef(childRef, null);
                if (outerCleanup) outerCleanup();
                else assignRef(ref, null);
              };
          }
        : (ref ?? childRef),
  };
  const target = merged as Record<string, unknown>;
  const childProps = child.props as Record<string, unknown>;
  for (const [name, handler] of Object.entries(outer)) {
    const childHandler = childProps[name];
    if (
      !/^on[A-Z]/u.test(name) ||
      typeof handler !== 'function' ||
      typeof childHandler !== 'function'
    )
      continue;
    target[name] = (event: { defaultPrevented?: boolean }, ...args: unknown[]) => {
      childHandler(event, ...args);
      if (!event.defaultPrevented) handler(event, ...args);
    };
  }
  return React.cloneElement(child, merged as Partial<P>);
}

export function useControlState<T>(
  value: T | undefined,
  initial: T,
  onChange?: (value: T) => void,
) {
  const [local, setLocal] = React.useState(initial);
  const current = value === undefined ? local : value;
  const latest = React.useRef({ current, onChange, controlled: value !== undefined });
  React.useLayoutEffect(() => {
    latest.current = { current, onChange, controlled: value !== undefined };
  }, [current, onChange, value]);
  const setCurrent = React.useCallback((next: T) => {
    if (next === latest.current.current) return;
    if (!latest.current.controlled) setLocal(next);
    latest.current.onChange?.(next);
  }, []);
  return [current, setCurrent] as const;
}

export const DialogOwner = React.createContext<string | undefined>(undefined);

export function focusableElements(parent: HTMLElement): HTMLElement[] {
  return Array.from(
    parent.querySelectorAll<HTMLElement>(
      'button, input, select, textarea, a[href], [tabindex], [contenteditable="true"]',
    ),
  ).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled') &&
      !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
      getComputedStyle(element).visibility !== 'hidden' &&
      getComputedStyle(element).display !== 'none',
  );
}

export function restoreFocus(target: HTMLElement | null) {
  if (target?.isConnected && target.getClientRects().length) target.focus({ preventScroll: true });
}

export interface OpenProps {
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
}

export type ButtonSurfaceProps = React.ComponentPropsWithoutRef<'button'> & {
  asChild?: boolean;
};
