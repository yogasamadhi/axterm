/** Browser-only public controls. Importing this module does not install styles. */
import * as React from 'react';
import { cx, ControlElement } from './control-behavior.tsx';
import { cssText } from './controls.css';

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
  type DialogContentProps,
  type DialogDescriptionProps,
  type DialogFooterProps,
  type DialogProps,
  type DialogTitleProps,
} from './dialog.tsx';
export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  type DropdownMenuContentProps,
  type DropdownMenuItemProps,
  type DropdownMenuProps,
  type SelectContentProps,
  type SelectItemProps,
  type SelectProps,
  type SelectTriggerProps,
  type TooltipContentProps,
  type TooltipProps,
  type TooltipProviderProps,
} from './floating-controls.tsx';
export {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type TabsContentProps,
  type TabsListProps,
  type TabsProps,
  type TabsTriggerProps,
} from './tabs.tsx';

/** Installed once by the UI renderer, with the same lifetime as its Client face. */
export const controlsCssText = cssText;

const variants = {
  primary: 'ax-ui-controls-primary',
  secondary: 'ax-ui-controls-secondary',
  ghost: 'ax-ui-controls-ghost',
  destructive: 'ax-ui-controls-destructive',
};
const sizes = {
  default: 'ax-ui-controls-normal',
  small: 'ax-ui-controls-small',
  icon: 'ax-ui-controls-icon',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants | null | undefined;
  size?: keyof typeof sizes | null | undefined;
  asChild?: boolean;
}
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'secondary', size = 'default', asChild, type = 'button', ...props },
  ref,
) {
  return (
    <ControlElement
      tag="button"
      asChild={asChild}
      elementProps={{
        type,
        ...props,
        className: cx(
          'ax-ui-controls-button',
          (variant && variants[variant]) || undefined,
          (size && sizes[size]) || undefined,
          className,
        ),
      }}
      ref={ref}
    />
  );
});

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;
export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={cx('ax-ui-controls-input', className)} {...props} />;
});
export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;
export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, ...props },
  ref,
) {
  return (
    <textarea
      ref={ref}
      className={cx('ax-ui-controls-input', 'ax-ui-controls-textarea', className)}
      {...props}
    />
  );
});
export type LabelProps = React.ComponentPropsWithoutRef<'label'> & { asChild?: boolean };
export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(function Label(
  { asChild, className, ...props },
  ref,
) {
  return (
    <ControlElement
      tag="label"
      asChild={asChild}
      elementProps={{ ...props, className: cx('ax-ui-controls-label', className) }}
      ref={ref}
    />
  );
});
