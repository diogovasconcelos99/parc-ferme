import { Button } from './Button';

/** Goes to the profile this one was opened from. */
export function BackButton({ onBack }: { readonly onBack: () => void }) {
  return (
    <Button variant="icon" aria-label="Back" title="Back" onClick={onBack}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M19 12H5M11 6l-6 6 6 6" />
      </svg>
    </Button>
  );
}

/** Closes every profile. */
export function CloseButton({ onClose }: { readonly onClose: () => void }) {
  return (
    <Button variant="icon" aria-label="Close" title="Close" onClick={onClose}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </Button>
  );
}
