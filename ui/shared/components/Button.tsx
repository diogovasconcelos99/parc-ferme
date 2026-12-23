import type { ComponentPropsWithRef } from 'react';
import styles from './Button.module.css';

/**
 * What a button is for. `primary` moves the game on, `secondary` is everything else, `debug` is a
 * tool for while the game is balanced, and `link` reads as text, such as a driver's name.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'debug' | 'link';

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
