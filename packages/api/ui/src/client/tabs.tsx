import * as React from 'react';
import { cx, ControlElement, useControlState } from './control-behavior.tsx';

interface TabsState {
  id: string;
  value: string;
  setValue(value: string): void;
  orientation: 'horizontal' | 'vertical';
  activationMode: 'automatic' | 'manual';
  dir: 'ltr' | 'rtl';
}
const TabsContext = React.createContext<TabsState | null>(null);
function useTabs() {
  const state = React.useContext(TabsContext);
  if (!state) throw new Error('Tabs parts require Tabs');
  return state;
}
type DivProps = React.ComponentPropsWithoutRef<'div'>;
export interface TabsProps extends DivProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  orientation?: TabsState['orientation'];
  activationMode?: TabsState['activationMode'];
  dir?: TabsState['dir'];
  asChild?: boolean;
}
export const Tabs = React.forwardRef<HTMLDivElement, TabsProps>(function Tabs(
  {
    value,
    defaultValue = '',
    onValueChange,
    orientation = 'horizontal',
    activationMode = 'automatic',
    dir = 'ltr',
    asChild,
    ...props
  },
  ref,
) {
  const [active, setValue] = useControlState(value, defaultValue, onValueChange);
  const id = React.useId();
  const state = React.useMemo(
    () => ({ id, value: active, setValue, orientation, activationMode, dir }),
    [id, active, setValue, orientation, activationMode, dir],
  );
  return (
    <TabsContext.Provider value={state}>
      <ControlElement
        tag="div"
        asChild={asChild}
        elementProps={{ dir, 'data-orientation': orientation, ...props }}
        ref={ref}
      />
    </TabsContext.Provider>
  );
});

export type TabsListProps = DivProps & { asChild?: boolean; loop?: boolean };
export const TabsList = React.forwardRef<HTMLDivElement, TabsListProps>(function TabsList(
  { loop = true, asChild, className, onKeyDown, ...props },
  ref,
) {
  const state = useTabs();
  return (
    <ControlElement
      tag="div"
      asChild={asChild}
      elementProps={{
        role: 'tablist',
        'aria-orientation': state.orientation,
        'data-orientation': state.orientation,
        ...props,
        className: cx('ax-ui-controls-tabsList', className),
        onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
          onKeyDown?.(event);
          if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
          const tabs = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>('[role=tab]:not(:disabled)'),
          );
          const index = tabs.indexOf(document.activeElement as HTMLElement);
          if (index < 0 || !tabs.length) return;
          const previous =
            state.orientation === 'vertical'
              ? 'ArrowUp'
              : state.dir === 'ltr'
                ? 'ArrowLeft'
                : 'ArrowRight';
          const next =
            state.orientation === 'vertical'
              ? 'ArrowDown'
              : state.dir === 'ltr'
                ? 'ArrowRight'
                : 'ArrowLeft';
          let target =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? tabs.length - 1
                : event.key === previous
                  ? index - 1
                  : event.key === next
                    ? index + 1
                    : undefined;
          if (target === undefined) return;
          event.preventDefault();
          if (loop) target = (target + tabs.length) % tabs.length;
          tabs[target]?.focus();
        },
      }}
      ref={ref}
    />
  );
});

export type TabsTriggerProps = React.ComponentPropsWithoutRef<'button'> & {
  value: string;
  asChild?: boolean;
};
export const TabsTrigger = React.forwardRef<HTMLButtonElement, TabsTriggerProps>(
  function TabsTrigger({ value, asChild, className, onClick, onFocus, ...props }, ref) {
    const state = useTabs();
    const selected = state.value === value;
    return (
      <ControlElement
        tag="button"
        asChild={asChild}
        elementProps={{
          type: 'button' as const,
          role: 'tab',
          id: state.id + '-tab-' + value,
          'aria-selected': selected,
          'aria-controls': state.id + '-panel-' + value,
          'data-state': selected ? 'active' : 'inactive',
          'data-disabled': props.disabled ? '' : undefined,
          'data-orientation': state.orientation,
          tabIndex: selected ? 0 : -1,
          ...props,
          className: cx('ax-ui-controls-tabsTrigger', className),
          onClick(event: React.MouseEvent<HTMLButtonElement>) {
            onClick?.(event);
            if (!event.defaultPrevented && !props.disabled) state.setValue(value);
          },
          onFocus(event: React.FocusEvent<HTMLButtonElement>) {
            onFocus?.(event);
            if (!event.defaultPrevented && !props.disabled && state.activationMode === 'automatic')
              state.setValue(value);
          },
        }}
        ref={ref}
      />
    );
  },
);

export type TabsContentProps = DivProps & {
  value: string;
  forceMount?: boolean;
  asChild?: boolean;
};
export const TabsContent = React.forwardRef<HTMLDivElement, TabsContentProps>(function TabsContent(
  { value, forceMount, asChild, hidden, className, children, ...props },
  ref,
) {
  const state = useTabs();
  const selected = state.value === value;
  return (
    <ControlElement
      tag="div"
      asChild={asChild && (forceMount || selected)}
      elementProps={{
        role: 'tabpanel',
        id: state.id + '-panel-' + value,
        'aria-labelledby': state.id + '-tab-' + value,
        'data-state': selected ? 'active' : 'inactive',
        'data-orientation': state.orientation,
        tabIndex: 0,
        ...props,
        hidden: hidden ?? !selected,
        className: cx('ax-ui-controls-tabsContent', className),
        children: forceMount || selected ? children : undefined,
      }}
      ref={ref}
    />
  );
});
