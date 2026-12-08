import * as React from 'react';
import { createPortal } from 'react-dom';
import {
  bindControlRef,
  cx,
  DialogOwner,
  ControlElement,
  restoreFocus,
  useControlState,
  type ButtonSurfaceProps,
  type OpenProps,
} from './control-behavior.tsx';

type Side = 'top' | 'right' | 'bottom' | 'left';
type Align = 'start' | 'center' | 'end';
interface PositionProps {
  align?: Align | undefined;
  side?: Side | undefined;
  sideOffset?: number | undefined;
  alignOffset?: number | undefined;
  collisionPadding?: number | Partial<Record<Side, number>> | undefined;
  avoidCollisions?: boolean | undefined;
}
type DivProps = React.ComponentPropsWithoutRef<'div'>;
type Ref = React.MutableRefObject<HTMLElement | null>;

function usePopupPosition(
  anchor: Ref,
  panel: Ref,
  {
    side = 'bottom',
    align = 'center',
    sideOffset = 0,
    alignOffset = 0,
    collisionPadding = 6,
    avoidCollisions = true,
  }: PositionProps,
) {
  React.useLayoutEffect(() => {
    const trigger = anchor.current,
      content = panel.current;
    if (!trigger || !content) return;
    const update = () => {
      const rect = trigger.getBoundingClientRect();
      const padding = (edge: Side) =>
        typeof collisionPadding === 'number' ? collisionPadding : (collisionPadding[edge] ?? 0);
      const available = {
        top: rect.top - padding('top'),
        right: window.innerWidth - rect.right - padding('right'),
        bottom: window.innerHeight - rect.bottom - padding('bottom'),
        left: rect.left - padding('left'),
      };
      const opposite = { top: 'bottom', bottom: 'top', right: 'left', left: 'right' } as const;
      const axis = side === 'top' || side === 'bottom';
      const preferredSize = axis ? content.scrollHeight : content.offsetWidth;
      const actual =
        avoidCollisions &&
        available[side] < preferredSize + sideOffset &&
        available[opposite[side]] > available[side]
          ? opposite[side]
          : side;
      content.style.setProperty('--ax-size-popup-trigger-width', rect.width + 'px');
      content.style.setProperty(
        '--ax-size-popup-available-height',
        Math.max(
          0,
          axis
            ? available[actual] - sideOffset
            : window.innerHeight - padding('top') - padding('bottom'),
        ) + 'px',
      );
      const { offsetWidth: width, offsetHeight: height } = content;
      const alignAt = (start: number, end: number, length: number) =>
        (align === 'start' ? start : align === 'end' ? end - length : (start + end - length) / 2) +
        alignOffset;
      const left =
        actual === 'left'
          ? rect.left - width - sideOffset
          : actual === 'right'
            ? rect.right + sideOffset
            : alignAt(rect.left, rect.right, width);
      const top =
        actual === 'top'
          ? rect.top - height - sideOffset
          : actual === 'bottom'
            ? rect.bottom + sideOffset
            : alignAt(rect.top, rect.bottom, height);
      const fit = (value: number, length: number, min: number, max: number) =>
        avoidCollisions ? Math.max(min, Math.min(value, max - length)) : value;
      content.style.setProperty(
        'left',
        fit(left, width, padding('left'), window.innerWidth - padding('right')) + 'px',
      );
      content.style.setProperty(
        'top',
        fit(top, height, padding('top'), window.innerHeight - padding('bottom')) + 'px',
      );
      content.setAttribute('data-side', actual);
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : undefined;
    observer?.observe(trigger);
    observer?.observe(content);
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [anchor, panel, side, align, sideOffset, alignOffset, collisionPadding, avoidCollisions]);
}

interface PopupState {
  id: string;
  open: boolean;
  setOpen(open: boolean): void;
  anchor: Ref;
  startAtEnd: React.MutableRefObject<boolean>;
  setStartAtEnd(last: boolean): void;
}
function usePopup({ open, defaultOpen = false, onOpenChange }: OpenProps) {
  const [shown, setOpen] = useControlState(open, defaultOpen, onOpenChange);
  const anchor = React.useRef<HTMLElement | null>(null);
  const startAtEnd = React.useRef(false);
  const setStartAtEnd = React.useCallback((last: boolean) => {
    startAtEnd.current = last;
  }, []);
  const id = React.useId();
  return React.useMemo(
    () => ({ id, open: shown, setOpen, anchor, startAtEnd, setStartAtEnd }),
    [id, shown, setOpen, setStartAtEnd],
  );
}

function usePopupKeys(
  state: PopupState,
  panel: Ref,
  itemsQuery: string,
  onCloseAutoFocus?: (event: Event) => void,
  onEscapeKeyDown?: (event: KeyboardEvent) => void,
  onPointerDownOutside?: (event: CustomEvent<{ originalEvent: PointerEvent }>) => void,
) {
  const callbacks = React.useRef({ onCloseAutoFocus, onEscapeKeyDown, onPointerDownOutside });
  const { anchor, startAtEnd, setOpen } = state;
  const search = React.useRef({ value: '', time: 0 });
  React.useLayoutEffect(() => {
    callbacks.current = { onCloseAutoFocus, onEscapeKeyDown, onPointerDownOutside };
  });
  React.useLayoutEffect(() => {
    const content = panel.current;
    if (!content) return;
    const trigger = anchor.current;
    const items = itemsIn(content, itemsQuery);
    const selected = items.find((item) => item.getAttribute('aria-selected') === 'true');
    (selected ?? (startAtEnd.current ? items.at(-1) : items[0]) ?? content).focus();
    let dismissedByPointer = false;
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || content.contains(target) || trigger?.contains(target))
        return;
      const custom = new CustomEvent('pointerDownOutside', {
        cancelable: true,
        detail: { originalEvent: event },
      });
      callbacks.current.onPointerDownOutside?.(custom);
      if (!custom.defaultPrevented) {
        dismissedByPointer = true;
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      const hadFocus =
        content.contains(document.activeElement) || document.activeElement === document.body;
      if (!dismissedByPointer && hadFocus) {
        const event = new Event('closeAutoFocus', { cancelable: true });
        callbacks.current.onCloseAutoFocus?.(event);
        if (!event.defaultPrevented) restoreFocus(trigger);
      } else if (!dismissedByPointer) {
        callbacks.current.onCloseAutoFocus?.(new Event('closeAutoFocus', { cancelable: true }));
      }
    };
  }, [anchor, itemsQuery, panel, setOpen, startAtEnd]);

  return (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      callbacks.current.onEscapeKeyDown?.(event.nativeEvent);
      if (!event.nativeEvent.defaultPrevented) setOpen(false);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    const items = itemsIn(event.currentTarget, itemsQuery);
    const index = items.indexOf(document.activeElement as HTMLElement);
    let next: HTMLElement | undefined;
    if (event.key === 'ArrowDown') next = items[(index + 1) % items.length];
    else if (event.key === 'ArrowUp')
      next = items[index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length];
    else if (event.key === 'Home') next = items[0];
    else if (event.key === 'End') next = items.at(-1);
    else if (
      event.key.length === 1 &&
      event.key !== ' ' &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      const now = Date.now();
      const value = (
        (now - search.current.time < 700 ? search.current.value : '') + event.key
      ).toLocaleLowerCase();
      search.current = { value, time: now };
      const pattern = Array.from(value).every((letter) => letter === value[0]) ? value[0] : value;
      next = [...items.slice(index + 1), ...items.slice(0, index + 1)].find((item) =>
        item.textContent
          ?.trim()
          .toLocaleLowerCase()
          .startsWith(pattern ?? ''),
      );
    }
    if (next) {
      event.preventDefault();
      next.focus();
    }
  };
}

function itemsIn(parent: HTMLElement, query: string) {
  return Array.from(parent.querySelectorAll<HTMLElement>(query)).filter(
    (item) => !item.matches('[aria-disabled="true"], :disabled'),
  );
}

interface PopupTriggerProps extends ButtonSurfaceProps {
  state: PopupState;
  popup: 'menu' | 'listbox';
}
const PopupTrigger = React.forwardRef<HTMLButtonElement, PopupTriggerProps>(function PopupTrigger(
  { state, popup, asChild, onClick, onKeyDown, ...props },
  ref,
) {
  const bind = React.useCallback(
    (node: HTMLButtonElement | null) => {
      return bindControlRef(state.anchor, ref, node);
    },
    [state.anchor, ref],
  );
  return (
    <ControlElement
      tag="button"
      asChild={asChild}
      elementProps={{
        type: 'button' as const,
        role: popup === 'listbox' ? 'combobox' : undefined,
        'aria-haspopup': popup,
        'aria-expanded': state.open,
        'aria-controls': state.open ? state.id : undefined,
        'data-state': state.open ? 'open' : 'closed',
        ...props,
        onClick(event: React.MouseEvent<HTMLButtonElement>) {
          onClick?.(event);
          if (event.defaultPrevented) return;
          state.setStartAtEnd(false);
          state.setOpen(!state.open);
        },
        onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
          onKeyDown?.(event);
          if (event.defaultPrevented || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp'))
            return;
          event.preventDefault();
          state.setStartAtEnd(event.key === 'ArrowUp');
          state.setOpen(true);
        },
      }}
      ref={bind}
    />
  );
});

export interface DropdownMenuProps extends OpenProps {
  modal?: boolean;
  dir?: 'ltr' | 'rtl';
  children?: React.ReactNode;
}
const MenuContext = React.createContext<PopupState | null>(null);
function useMenu() {
  const state = React.useContext(MenuContext);
  if (!state) throw new Error('Menu parts require a DropdownMenu');
  return state;
}
export function DropdownMenu({ children, ...props }: DropdownMenuProps) {
  const state = usePopup(props);
  return <MenuContext.Provider value={state}>{children}</MenuContext.Provider>;
}
export const DropdownMenuTrigger = React.forwardRef<HTMLButtonElement, ButtonSurfaceProps>(
  function DropdownMenuTrigger(props, ref) {
    return <PopupTrigger {...props} state={useMenu()} popup="menu" ref={ref} />;
  },
);
export function DropdownMenuPortal({
  children,
  container,
}: {
  children?: React.ReactNode;
  container?: HTMLElement | null;
  forceMount?: boolean;
}) {
  return typeof document === 'undefined'
    ? null
    : createPortal(children, container ?? document.body);
}
export interface DropdownMenuContentProps extends DivProps, PositionProps {
  asChild?: boolean;
  loop?: boolean;
  forceMount?: boolean;
  onCloseAutoFocus?: (event: Event) => void;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  onPointerDownOutside?: (event: CustomEvent<{ originalEvent: PointerEvent }>) => void;
}
export const DropdownMenuContent = React.forwardRef<HTMLDivElement, DropdownMenuContentProps>(
  function DropdownMenuContent(props, ref) {
    const state = useMenu();
    return state.open ? <MenuPanel {...props} ref={ref} state={state} /> : null;
  },
);
const MenuPanel = React.forwardRef<
  HTMLDivElement,
  DropdownMenuContentProps & { state: PopupState }
>(function MenuPanel(
  {
    state,
    asChild,
    onCloseAutoFocus,
    onEscapeKeyDown,
    onPointerDownOutside,
    side,
    align,
    sideOffset,
    alignOffset,
    collisionPadding,
    avoidCollisions,
    loop: _loop,
    forceMount: _forceMount,
    onKeyDown,
    style,
    ...props
  },
  ref,
) {
  const owner = React.useContext(DialogOwner);
  const panel = React.useRef<HTMLDivElement | null>(null);
  usePopupPosition(state.anchor, panel, {
    side,
    align,
    sideOffset,
    alignOffset,
    collisionPadding,
    avoidCollisions,
  });
  const keyDown = usePopupKeys(
    state,
    panel,
    '[role^="menuitem"]',
    onCloseAutoFocus,
    onEscapeKeyDown,
    onPointerDownOutside,
  );
  return (
    <ControlElement
      tag="div"
      asChild={asChild}
      elementProps={{
        id: state.id,
        role: 'menu',
        tabIndex: -1,
        'data-ax-dialog-owner': owner,
        'data-state': 'open',
        ...props,
        style: { ...style, position: 'fixed' as const },
        onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
          onKeyDown?.(event);
          keyDown(event);
        },
      }}
      ref={(node) => {
        return bindControlRef(panel, ref, node);
      }}
    />
  );
});
export interface DropdownMenuItemProps extends Omit<DivProps, 'onSelect'> {
  asChild?: boolean;
  disabled?: boolean | undefined;
  textValue?: string;
  onSelect?: (event: Event) => void;
}
export const DropdownMenuItem = React.forwardRef<HTMLDivElement, DropdownMenuItemProps>(
  function DropdownMenuItem(
    { asChild, disabled, onSelect, onClick, onPointerMove, onFocus, onBlur, textValue, ...props },
    ref,
  ) {
    const { setOpen } = useMenu();
    const [active, setActive] = React.useState(false);
    return (
      <ControlElement<HTMLDivElement, DivProps>
        tag="div"
        asChild={asChild}
        elementProps={{
          role: 'menuitem',
          tabIndex: -1,
          'aria-disabled': disabled || undefined,
          ...props,
          ...{
            'data-disabled': disabled ? '' : undefined,
            'data-highlighted': active ? '' : undefined,
            'data-text-value': textValue,
          },
          onFocus(event) {
            onFocus?.(event);
            if (!disabled) setActive(true);
          },
          onBlur(event) {
            onBlur?.(event);
            setActive(false);
          },
          onPointerMove(event) {
            onPointerMove?.(event);
            if (!event.defaultPrevented && !disabled)
              event.currentTarget.focus({ preventScroll: true });
          },
          onKeyDown(event) {
            props.onKeyDown?.(event);
            if (event.defaultPrevented || disabled || (event.key !== 'Enter' && event.key !== ' '))
              return;
            event.preventDefault();
            event.currentTarget.click();
          },
          onClick(event) {
            if (disabled) {
              event.preventDefault();
              return;
            }
            onClick?.(event);
            if (event.defaultPrevented) return;
            const selected = new Event('select', { cancelable: true });
            onSelect?.(selected);
            if (!selected.defaultPrevented) setOpen(false);
          },
        }}
        ref={ref}
      />
    );
  },
);

export interface SelectProps extends OpenProps {
  value?: string | undefined;
  defaultValue?: string | undefined;
  onValueChange?: ((value: string) => void) | undefined;
  name?: string;
  required?: boolean;
  disabled?: boolean | undefined;
  dir?: 'ltr' | 'rtl';
  form?: string;
  children?: React.ReactNode;
}
interface SelectState extends PopupState {
  value: string;
  setValue(value: string): void;
  disabled: boolean;
  required: boolean;
  options: ReadonlyMap<string, React.ReactNode>;
}
const SelectContext = React.createContext<SelectState | null>(null);
function useSelect() {
  const state = React.useContext(SelectContext);
  if (!state) throw new Error('Select parts require a Select');
  return state;
}
export function Select({
  children,
  value,
  defaultValue = '',
  onValueChange,
  name,
  disabled = false,
  required = false,
  form,
  ...props
}: SelectProps) {
  const popup = usePopup(props);
  const [selected, setValue] = useControlState(value, defaultValue, onValueChange);
  const options = new Map<string, React.ReactNode>();
  function collect(elements: React.ReactNode) {
    React.Children.forEach(elements, (element) => {
      if (!React.isValidElement<{ value?: string; children?: React.ReactNode }>(element)) return;
      if (element.type === SelectItem && typeof element.props.value === 'string')
        options.set(element.props.value, element.props.children);
      else if (element.props.children) collect(element.props.children);
    });
  }
  collect(children);
  const state = { ...popup, value: selected, setValue, disabled, required, options };
  return (
    <SelectContext.Provider value={state}>
      {children}
      {name && <input type="hidden" name={name} form={form} value={selected} disabled={disabled} />}
    </SelectContext.Provider>
  );
}
export function SelectValue({
  placeholder,
  children,
  ...props
}: React.ComponentPropsWithoutRef<'span'> & { placeholder?: React.ReactNode }) {
  const state = useSelect();
  return (
    <span {...props}>
      {children ?? (state.value ? (state.options.get(state.value) ?? state.value) : placeholder)}
    </span>
  );
}
export type SelectTriggerProps = ButtonSurfaceProps;
export const SelectTrigger = React.forwardRef<HTMLButtonElement, SelectTriggerProps>(
  function SelectTrigger({ className, children, ...props }, ref) {
    const state = useSelect();
    return (
      <PopupTrigger
        {...props}
        state={state}
        ref={ref}
        popup="listbox"
        aria-required={state.required}
        disabled={props.disabled || state.disabled}
        className={cx('ax-ui-controls-input', 'ax-ui-controls-selectTrigger', className)}
      >
        {props.asChild ? (
          children
        ) : (
          <>
            {children}
            <span aria-hidden>▾</span>
          </>
        )}
      </PopupTrigger>
    );
  },
);
export interface SelectContentProps extends DivProps, PositionProps {
  position?: 'popper' | 'item-aligned';
  container?: HTMLElement | null;
  onCloseAutoFocus?: (event: Event) => void;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
}
export const SelectContent = React.forwardRef<HTMLDivElement, SelectContentProps>(
  function SelectContent({ container, ...props }, ref) {
    const state = useSelect();
    if (!state.open || typeof document === 'undefined') return null;
    return createPortal(
      <SelectPanel {...props} ref={ref} state={state} />,
      container ?? document.body,
    );
  },
);
const SelectPanel = React.forwardRef<HTMLDivElement, SelectContentProps & { state: SelectState }>(
  function SelectPanel(
    {
      state,
      className,
      side,
      align = 'start',
      sideOffset = 4,
      alignOffset,
      collisionPadding,
      avoidCollisions,
      position: _position,
      onCloseAutoFocus,
      onEscapeKeyDown,
      onKeyDown,
      children,
      ...props
    },
    ref,
  ) {
    const owner = React.useContext(DialogOwner);
    const panel = React.useRef<HTMLDivElement | null>(null);
    usePopupPosition(state.anchor, panel, {
      side,
      align,
      sideOffset,
      alignOffset,
      collisionPadding,
      avoidCollisions,
    });
    const keyDown = usePopupKeys(
      state,
      panel,
      '[role="option"]',
      onCloseAutoFocus,
      onEscapeKeyDown,
    );
    return (
      <div
        {...props}
        ref={(node) => {
          return bindControlRef(panel, ref, node);
        }}
        id={state.id}
        role="listbox"
        tabIndex={-1}
        data-state="open"
        data-ax-dialog-owner={owner}
        className={cx('ax-ui-controls-selectContent', className)}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          keyDown(event);
        }}
      >
        <div className="ax-ui-controls-viewport">{children}</div>
      </div>
    );
  },
);

export interface SelectItemProps extends DivProps {
  value: string;
  disabled?: boolean | undefined;
  textValue?: string;
}
export const SelectItem = React.forwardRef<HTMLDivElement, SelectItemProps>(function SelectItem(
  { value, disabled, textValue, children, className, onClick, onPointerMove, onKeyDown, ...props },
  ref,
) {
  const state = useSelect();
  const selected = state.value === value;
  return (
    <div
      {...props}
      ref={ref}
      tabIndex={-1}
      role="option"
      className={cx('ax-ui-controls-selectItem', className)}
      aria-selected={selected}
      aria-disabled={disabled || undefined}
      data-disabled={disabled ? '' : undefined}
      data-text-value={textValue}
      data-state={selected ? 'checked' : 'unchecked'}
      onPointerMove={(event) => {
        onPointerMove?.(event);
        if (!event.defaultPrevented && !disabled)
          event.currentTarget.focus({ preventScroll: true });
      }}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || disabled) return;
        state.setValue(value);
        state.setOpen(false);
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (!event.defaultPrevented && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          event.currentTarget.click();
        }
      }}
    >
      {children}
      {selected && (
        <span className="ax-ui-controls-indicator" aria-hidden="true">
          ✓
        </span>
      )}
    </div>
  );
});

export interface TooltipProviderProps {
  delayDuration?: number;
  skipDelayDuration?: number;
  disableHoverableContent?: boolean;
  children?: React.ReactNode;
}
const TooltipDelay = React.createContext(700);
export function TooltipProvider({ delayDuration = 700, children }: TooltipProviderProps) {
  return <TooltipDelay.Provider value={delayDuration}>{children}</TooltipDelay.Provider>;
}
export interface TooltipProps extends OpenProps {
  delayDuration?: number;
  disableHoverableContent?: boolean;
  children?: React.ReactNode;
}
const TooltipContext = React.createContext<
  | (PopupState & {
      show(immediate?: boolean): void;
      hide(delay?: number): void;
      hoverable: boolean;
      landmark: HTMLElement | null;
      setLandmark: (landmark: HTMLElement | null) => void;
    })
  | null
>(null);
function useTooltip() {
  const state = React.useContext(TooltipContext);
  if (!state) throw new Error('Tooltip parts require a Tooltip');
  return state;
}
export function Tooltip({
  children,
  delayDuration,
  disableHoverableContent,
  ...props
}: TooltipProps) {
  const state = usePopup(props);
  const inheritedDelay = React.useContext(TooltipDelay);
  const [landmark, setLandmark] = React.useState<HTMLElement | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const stateWithEvents = {
    ...state,
    hoverable: !disableHoverableContent,
    landmark,
    setLandmark,
    show(immediate = false) {
      clearTimeout(timer.current);
      if (immediate || state.open) state.setOpen(true);
      else timer.current = setTimeout(() => state.setOpen(true), delayDuration ?? inheritedDelay);
    },
    hide(delay = 0) {
      clearTimeout(timer.current);
      if (delay) timer.current = setTimeout(() => state.setOpen(false), delay);
      else state.setOpen(false);
    },
  };
  return <TooltipContext.Provider value={stateWithEvents}>{children}</TooltipContext.Provider>;
}
export const TooltipTrigger = React.forwardRef<HTMLButtonElement, ButtonSurfaceProps>(
  function TooltipTrigger(
    {
      asChild,
      onPointerEnter,
      onPointerLeave,
      onPointerDown,
      onFocus,
      onBlur,
      onKeyDown,
      ...props
    },
    ref,
  ) {
    const state = useTooltip();
    const { anchor, setLandmark } = state;
    const bind = React.useCallback(
      (node: HTMLButtonElement | null) => {
        setLandmark(
          node?.closest<HTMLElement>(
            'main,aside,[role="region"],[role="complementary"],[role="dialog"],[role="alertdialog"]',
          ) ?? null,
        );
        return bindControlRef(anchor, ref, node);
      },
      [anchor, ref, setLandmark],
    );
    return (
      <ControlElement
        tag="button"
        asChild={asChild}
        elementProps={{
          type: 'button' as const,
          'aria-describedby': state.open ? state.id : undefined,
          'data-state': state.open ? 'instant-open' : 'closed',
          ...props,
          onPointerEnter(event: React.PointerEvent<HTMLButtonElement>) {
            onPointerEnter?.(event);
            if (!event.defaultPrevented && event.pointerType !== 'touch') state.show();
          },
          onPointerLeave(event: React.PointerEvent<HTMLButtonElement>) {
            onPointerLeave?.(event);
            if (!event.defaultPrevented) state.hide(state.hoverable ? 100 : 0);
          },
          onPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
            onPointerDown?.(event);
            state.hide();
          },
          onFocus(event: React.FocusEvent<HTMLButtonElement>) {
            onFocus?.(event);
            if (!event.defaultPrevented && event.currentTarget.matches(':focus-visible'))
              state.show(true);
          },
          onBlur(event: React.FocusEvent<HTMLButtonElement>) {
            onBlur?.(event);
            state.hide();
          },
          onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
            onKeyDown?.(event);
            if (event.key === 'Escape' && state.open && !event.defaultPrevented) {
              event.preventDefault();
              event.stopPropagation();
              state.hide();
            }
          },
        }}
        ref={bind}
      />
    );
  },
);
export interface TooltipContentProps extends DivProps, PositionProps {
  container?: HTMLElement | null;
}
export const TooltipContent = React.forwardRef<HTMLDivElement, TooltipContentProps>(
  function TooltipContent({ container, ...props }, ref) {
    const state = useTooltip();
    if (!state.open || typeof document === 'undefined') return null;
    return createPortal(
      <TooltipPanel {...props} ref={ref} />,
      (container === undefined ? state.landmark : container) ?? document.body,
    );
  },
);
const TooltipPanel = React.forwardRef<HTMLDivElement, TooltipContentProps>(function TooltipPanel(
  {
    className,
    side = 'top',
    align,
    sideOffset = 6,
    alignOffset,
    collisionPadding,
    avoidCollisions,
    onPointerEnter,
    onPointerLeave,
    children,
    ...props
  },
  ref,
) {
  const state = useTooltip();
  const owner = React.useContext(DialogOwner);
  const panel = React.useRef<HTMLDivElement | null>(null);
  const { anchor, setOpen } = state;
  React.useEffect(() => {
    const dismissHoveredTooltip = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || anchor.current === document.activeElement) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('keydown', dismissHoveredTooltip, true);
    return () => document.removeEventListener('keydown', dismissHoveredTooltip, true);
  }, [anchor, setOpen]);
  usePopupPosition(state.anchor, panel, {
    side,
    align,
    sideOffset,
    alignOffset,
    collisionPadding,
    avoidCollisions,
  });
  return (
    <div
      {...props}
      id={state.id}
      role="tooltip"
      data-ax-dialog-owner={owner}
      ref={(node) => {
        return bindControlRef(panel, ref, node);
      }}
      className={cx('ax-ui-controls-tooltip', className)}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        if (state.hoverable) state.show(true);
      }}
      onPointerLeave={(event) => {
        onPointerLeave?.(event);
        state.hide();
      }}
    >
      {children}
      <span className="ax-ui-controls-arrow" aria-hidden="true" />
    </div>
  );
});
