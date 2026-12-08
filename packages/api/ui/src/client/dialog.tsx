import * as React from 'react';
import { createPortal } from 'react-dom';
import {
  bindControlRef,
  cx,
  DialogOwner,
  focusableElements,
  ControlElement,
  restoreFocus,
  useControlState,
  type ButtonSurfaceProps,
  type OpenProps,
} from './control-behavior.tsx';

interface DialogState {
  open: boolean;
  modal: boolean;
  id: string;
  setOpen: (open: boolean) => void;
  trigger: React.MutableRefObject<HTMLElement | null>;
}
const DialogContext = React.createContext<DialogState | null>(null);
const openDialogs: { element: HTMLElement; id: string; modal: boolean }[] = [];
const hiddenForModal = new Map<Element, string | null>();
let modalObserver: MutationObserver | undefined;

function updateModalAccessibility() {
  modalObserver?.disconnect();
  const index = openDialogs.findLastIndex((dialog) => dialog.modal);
  const hidden = new Set<Element>();
  if (index !== -1) {
    const active = openDialogs.slice(index);
    const parents = new Set<Element>();
    const visible = new Set<Element>(active.map((dialog) => dialog.element));
    const owners = new Set(active.map((dialog) => dialog.id));
    for (const popup of document.querySelectorAll('[data-ax-dialog-owner]')) {
      if (owners.has(popup.getAttribute('data-ax-dialog-owner') ?? '')) visible.add(popup);
    }
    for (const element of visible) {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        parents.add(parent);
        if (parent === document.body) break;
      }
    }
    modalObserver ??= new MutationObserver(updateModalAccessibility);
    for (const parent of parents) {
      if (visible.has(parent)) continue;
      modalObserver.observe(parent, { childList: true });
      for (const child of parent.children) {
        if (!parents.has(child) && !visible.has(child) && !child.hasAttribute('aria-live'))
          hidden.add(child);
      }
    }
  }
  for (const [element, original] of hiddenForModal) {
    if (hidden.has(element)) continue;
    if (original === null) element.removeAttribute('aria-hidden');
    else element.setAttribute('aria-hidden', original);
    hiddenForModal.delete(element);
  }
  for (const element of hidden) {
    const current = element.getAttribute('aria-hidden');
    if (current === 'true') continue;
    hiddenForModal.set(element, current);
    element.setAttribute('aria-hidden', 'true');
  }
}

function useDialog() {
  const state = React.useContext(DialogContext);
  if (!state) throw new Error('Dialog parts require a Dialog');
  return state;
}

export interface DialogProps extends OpenProps {
  modal?: boolean;
  children?: React.ReactNode;
}

export function Dialog({
  open,
  defaultOpen = false,
  onOpenChange,
  modal = true,
  children,
}: DialogProps) {
  const [shown, setOpen] = useControlState(open, defaultOpen, onOpenChange);
  const trigger = React.useRef<HTMLElement | null>(null);
  const id = React.useId();
  const state = React.useMemo(
    () => ({ open: shown, modal, setOpen, trigger, id }),
    [shown, modal, setOpen, id],
  );
  return <DialogContext.Provider value={state}>{children}</DialogContext.Provider>;
}

export const DialogTrigger = React.forwardRef<HTMLButtonElement, ButtonSurfaceProps>(
  function DialogTrigger({ asChild, onClick, ...props }, ref) {
    const state = useDialog();
    return (
      <ControlElement
        tag="button"
        asChild={asChild}
        elementProps={{
          type: 'button' as const,
          'aria-haspopup': 'dialog' as const,
          'aria-expanded': state.open,
          'aria-controls': state.id,
          'data-state': state.open ? 'open' : 'closed',
          ...props,
          onClick(event: React.MouseEvent<HTMLButtonElement>) {
            onClick?.(event);
            if (!event.defaultPrevented) state.setOpen(!state.open);
          },
        }}
        ref={(element) => {
          return bindControlRef(state.trigger, ref, element);
        }}
      />
    );
  },
);

export const DialogClose = React.forwardRef<HTMLButtonElement, ButtonSurfaceProps>(
  function DialogClose({ asChild, onClick, ...props }, ref) {
    const { setOpen } = useDialog();
    return (
      <ControlElement
        tag="button"
        asChild={asChild}
        elementProps={{
          type: 'button' as const,
          ...props,
          onClick(event: React.MouseEvent<HTMLButtonElement>) {
            onClick?.(event);
            if (!event.defaultPrevented) setOpen(false);
          },
        }}
        ref={ref}
      />
    );
  },
);

type OutsideEvent<T extends Event> = CustomEvent<{ originalEvent: T }>;

function dispatchAutoFocus(element: HTMLElement, type: string, listener?: (event: Event) => void) {
  const event = new Event(type, { cancelable: true });
  if (listener) element.addEventListener(type, listener, { once: true });
  element.dispatchEvent(event);
  return event;
}

export interface DialogContentProps extends React.ComponentPropsWithoutRef<'div'> {
  asChild?: boolean;
  closeLabel?: string;
  overlayClassName?: string;
  container?: HTMLElement | null;
  forceMount?: boolean;
  onOpenAutoFocus?: (event: Event) => void;
  onCloseAutoFocus?: (event: Event) => void;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  onPointerDownOutside?: (event: OutsideEvent<PointerEvent>) => void;
  onFocusOutside?: (event: OutsideEvent<FocusEvent>) => void;
  onInteractOutside?: (event: OutsideEvent<PointerEvent | FocusEvent>) => void;
}

export const DialogContent = React.forwardRef<HTMLDivElement, DialogContentProps>(
  function DialogContent(props, ref) {
    const state = useDialog();
    if ((!state.open && !props.forceMount) || typeof document === 'undefined') return null;
    return createPortal(
      <DialogOwner.Provider value={state.id}>
        {state.open && state.modal && (
          <div
            aria-hidden="true"
            className={cx('ax-ui-controls-overlay', props.overlayClassName)}
            data-state="open"
          />
        )}
        <DialogPanel {...props} ref={ref} />
      </DialogOwner.Provider>,
      props.container ?? document.body,
    );
  },
);

const DialogPanel = React.forwardRef<HTMLDivElement, DialogContentProps>(function DialogPanel(
  {
    asChild,
    closeLabel,
    children,
    className,
    container: _container,
    forceMount: _forceMount,
    overlayClassName: _overlayClassName,
    onOpenAutoFocus,
    onCloseAutoFocus,
    onEscapeKeyDown,
    onPointerDownOutside,
    onFocusOutside,
    onInteractOutside,
    ...props
  },
  ref,
) {
  const { id, open, modal, setOpen, trigger } = useDialog();
  const panel = React.useRef<HTMLDivElement | null>(null);
  const opener = React.useRef<HTMLElement | null>(null);
  const events = React.useRef({
    onOpenAutoFocus,
    onCloseAutoFocus,
    onEscapeKeyDown,
    onPointerDownOutside,
    onFocusOutside,
    onInteractOutside,
  });
  React.useLayoutEffect(() => {
    events.current = {
      onOpenAutoFocus,
      onCloseAutoFocus,
      onEscapeKeyDown,
      onPointerDownOutside,
      onFocusOutside,
      onInteractOutside,
    };
  });
  React.useInsertionEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      !panel.current?.contains(active)
    )
      opener.current = active;
  }, [open]);
  const bind = React.useCallback(
    (element: HTMLDivElement | null) => {
      return bindControlRef(panel, ref, element);
    },
    [ref],
  );
  React.useLayoutEffect(() => {
    const element = panel.current;
    if (!open || !element) return;
    const triggerAtOpen = trigger.current;
    const layer = { element, id, modal };
    openDialogs.push(layer);
    const topmost = () => openDialogs.at(-1) === layer;
    const owns = (target: EventTarget | null) =>
      target instanceof Element &&
      (element.contains(target) ||
        target.closest('[data-ax-dialog-owner]')?.getAttribute('data-ax-dialog-owner') === id);
    const openEvent = dispatchAutoFocus(element, 'openAutoFocus', events.current.onOpenAutoFocus);
    if (!openEvent.defaultPrevented && !owns(document.activeElement))
      (focusableElements(element)[0] ?? element).focus();
    updateModalAccessibility();

    const keyboard = (event: KeyboardEvent) => {
      if (!topmost() || event.defaultPrevented) return;
      if (event.key === 'Escape') {
        events.current.onEscapeKeyDown?.(event);
        if (!event.defaultPrevented) {
          event.preventDefault();
          setOpen(false);
        }
      }
      if (event.key !== 'Tab' || !modal || !element.contains(document.activeElement)) return;
      const items = focusableElements(element);
      const first = items[0] ?? element;
      const last = items.at(-1) ?? first;
      const active = document.activeElement;
      if (
        event.shiftKey
          ? active === first || active === element
          : active === last || active === element
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    const pointer = (event: PointerEvent) => {
      if (
        !topmost() ||
        owns(event.target) ||
        trigger.current?.contains(event.target as Node) ||
        event.button !== 0 ||
        event.ctrlKey
      )
        return;
      const outside = new CustomEvent('pointerDownOutside', {
        cancelable: true,
        detail: { originalEvent: event },
      });
      events.current.onPointerDownOutside?.(outside);
      events.current.onInteractOutside?.(outside);
      if (!outside.defaultPrevented) setOpen(false);
    };
    const focus = (event: FocusEvent) => {
      if (!topmost() || owns(event.target)) return;
      const outside = new CustomEvent('focusOutside', {
        cancelable: true,
        detail: { originalEvent: event },
      });
      events.current.onFocusOutside?.(outside);
      events.current.onInteractOutside?.(outside);
      if (modal) (focusableElements(element)[0] ?? element).focus();
      else if (!outside.defaultPrevented && !trigger.current?.contains(event.target as Node))
        setOpen(false);
    };
    document.addEventListener('keydown', keyboard);
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('focusin', focus);
    return () => {
      openDialogs.splice(openDialogs.indexOf(layer), 1);
      updateModalAccessibility();
      document.removeEventListener('keydown', keyboard);
      document.removeEventListener('pointerdown', pointer);
      document.removeEventListener('focusin', focus);
      const target = opener.current ?? triggerAtOpen;
      opener.current = null;
      setTimeout(() => {
        if (openDialogs.some((dialog) => dialog.element === element)) return;
        const event = dispatchAutoFocus(element, 'closeAutoFocus', events.current.onCloseAutoFocus);
        const active = document.activeElement;
        if (!event.defaultPrevented && (!active || active === document.body || owns(active)))
          restoreFocus(target);
      }, 0);
    };
  }, [id, modal, open, setOpen, trigger]);

  const close = closeLabel && (
    <DialogClose
      className="ax-ui-controls-button ax-ui-controls-ghost ax-ui-controls-icon ax-ui-controls-close"
      aria-label={closeLabel}
    >
      ×
    </DialogClose>
  );
  const child =
    asChild && close
      ? (React.Children.only(children) as React.ReactElement<{ children?: React.ReactNode }>)
      : undefined;
  const content = child ? (
    React.cloneElement(child, undefined, child.props.children, close)
  ) : asChild ? (
    children
  ) : (
    <>
      {children}
      {close}
    </>
  );
  return (
    <ControlElement
      tag="div"
      asChild={asChild}
      elementProps={{
        role: 'dialog',
        tabIndex: -1,
        id,
        'aria-labelledby': id + '-title',
        'aria-describedby': id + '-description',
        'aria-modal': modal || undefined,
        'data-state': open ? 'open' : 'closed',
        ...props,
        hidden: !open || props.hidden,
        className: cx('ax-ui-controls-dialog', className),
        children: content,
      }}
      ref={bind}
    />
  );
});

export type DialogTitleProps = React.ComponentPropsWithoutRef<'h2'> & { asChild?: boolean };
export const DialogTitle = React.forwardRef<HTMLHeadingElement, DialogTitleProps>(
  function DialogTitle({ asChild, className, ...props }, ref) {
    const { id } = useDialog();
    return (
      <ControlElement
        tag="h2"
        asChild={asChild}
        elementProps={{
          id: id + '-title',
          ...props,
          className: cx('ax-ui-controls-title', className),
        }}
        ref={ref}
      />
    );
  },
);

export type DialogDescriptionProps = React.ComponentPropsWithoutRef<'p'> & { asChild?: boolean };
export const DialogDescription = React.forwardRef<HTMLParagraphElement, DialogDescriptionProps>(
  function DialogDescription({ asChild, className, ...props }, ref) {
    const { id } = useDialog();
    return (
      <ControlElement
        tag="p"
        asChild={asChild}
        elementProps={{
          id: id + '-description',
          ...props,
          className: cx('ax-ui-controls-description', className),
        }}
        ref={ref}
      />
    );
  },
);

export type DialogFooterProps = React.HTMLAttributes<HTMLDivElement>;
export function DialogFooter({ className, ...props }: DialogFooterProps) {
  return <div {...props} className={cx('ax-ui-controls-footer', className)} />;
}
