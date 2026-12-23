import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import table from './Table.module.css';

/* The parts of a table that have a look of their own, so that screens never pick class names. */

type HeaderProps = ComponentPropsWithoutRef<'th'>;
type CellProps = ComponentPropsWithoutRef<'td'>;

function joinClassNames(...classNames: readonly (string | false | undefined)[]) {
  return classNames.filter(Boolean).join(' ') || undefined;
}

export function NumberHeader({ className, ...headerProps }: HeaderProps) {
  return <th scope="col" className={joinClassNames(table.number, className)} {...headerProps} />;
}

export function NumberCell({ className, ...cellProps }: CellProps) {
  return <td className={joinClassNames(table.number, className)} {...cellProps} />;
}

/** The header of a column shown while the game is balanced. */
export function DebugHeader({ className, ...headerProps }: HeaderProps) {
  return <th scope="col" className={joinClassNames(table.debug, className)} {...headerProps} />;
}

export function DebugCell({ className, ...cellProps }: CellProps) {
  return <td className={joinClassNames(table.debug, className)} {...cellProps} />;
}

/** A placeholder spanning the rest of its row, such as "None yet". */
export function EmptyCell({ className, ...cellProps }: CellProps) {
  return <td className={joinClassNames(table.empty, className)} {...cellProps} />;
}

interface TableRowProps extends ComponentPropsWithoutRef<'tr'> {
  /** Stands the row out, such as the player's own. */
  readonly highlighted?: boolean;
}

export function TableRow({ highlighted = false, className, ...rowProps }: TableRowProps) {
  return <tr className={joinClassNames(highlighted && table.highlight, className)} {...rowProps} />;
}

/** A quieter second line inside a cell, or with `inline`, a quieter note after its value. */
export function CellDetail({
  debug = false,
  inline = false,
  children,
}: {
  readonly debug?: boolean;
  readonly inline?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <span className={joinClassNames(table.detail, inline && table.inline, debug && table.debug)}>
      {children}
    </span>
  );
}

/** A position in brackets after a value, at a fixed width so that the values line up. */
export function Rank({ children }: { readonly children: ReactNode }) {
  return <span className={table.rank}>{children}</span>;
}

/** A short tag after a name, such as a rookie or champion mark. */
export function Marker({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <span className={table.marker} title={title}>
      {children}
    </span>
  );
}

/** An arrow between two values, such as the old and new team of a transfer. */
export function Arrow({ label }: { readonly label: string }) {
  return (
    <span className={table.arrow} role="img" aria-label={label}>
      →
    </span>
  );
}
