import type { ComponentPropsWithRef } from 'react';
import styles from './Button.module.css';

/**
 * What a button is for. `primary` moves the game on, `secondary` is everything else, `quiet` is a
 * shortcut kept out of the way, `debug` is a
 * tool for while the game is balanced, `danger` cannot be undone (`danger-outline` offers it, `danger`
 * confirms it), and `link` reads as text, such as a driver's name, `action-link` as blue text, and `icon` is a
 * bare square around an icon.
 */
type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'quiet'
  | 'debug'
  | 'danger'
  | 'danger-outline'
  | 'link'
  | 'action-link'
  | 'icon';

interface ButtonProps extends Omit<ComponentPropsWithRef<'button'>, 'type'> {
  readonly variant?: ButtonVariant;
}

export function Button({ variant = 'secondary', className, ...buttonProps }: ButtonProps) {
  const classNames = [variant !== 'secondary' && styles[variant], className]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="button"
      data-variant={variant}
      className={classNames || undefined}
      {...buttonProps}
    />
  );
}
