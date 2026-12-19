import { useId } from 'react';

export interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** A native checkbox with role="switch": keyboard and screen readers work as is. */
export function Switch({ label, checked, onChange }: SwitchProps) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center gap-3">
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className={
          'relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border ' +
          'border-border-strong bg-surface-muted motion-safe:transition-colors ' +
          'checked:border-primary checked:bg-primary ' +
          "before:absolute before:top-0.5 before:left-0.5 before:size-4.5 before:rounded-full before:bg-fg-muted before:content-[''] " +
          'motion-safe:before:transition-transform checked:before:translate-x-5 checked:before:bg-primary-fg'
        }
      />
      <label htmlFor={id} className="cursor-pointer text-fg">
        {label}
      </label>
    </div>
  );
}
