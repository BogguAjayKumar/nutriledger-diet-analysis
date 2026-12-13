import React from 'react';
import { Calendar } from 'lucide-react';
import { formatDateDMY } from '../utils/dateFormat';

interface DateInputProps {
  value: string;
  onChange: (isoDate: string) => void;
  className?: string;
  ariaLabel?: string;
  min?: string;
  max?: string;
}

/**
 * Date picker that always displays DD/MM/YYYY regardless of browser/Android locale,
 * while still opening the native calendar picker on tap or click.
 */
export const DateInput: React.FC<DateInputProps> = ({
  value,
  onChange,
  className = '',
  ariaLabel = 'Select date',
  min,
  max,
}) => {
  return (
    <div
      className={`relative inline-flex items-center justify-between gap-2 select-none ${className}`}
    >
      <span className="pointer-events-none tabular-nums">
        {formatDateDMY(value) || 'DD/MM/YYYY'}
      </span>
      <Calendar className="pointer-events-none h-3.5 w-3.5 shrink-0 opacity-60" />
      <input
        type="date"
        aria-label={ariaLabel}
        value={value}
        min={min}
        max={max}
        onClick={(e) => {
          const input = e.currentTarget as HTMLInputElement & { showPicker?: () => void };
          try {
            input.showPicker?.();
          } catch {
            // Native fallback handles tap/click automatically on Android/iOS WebView
          }
        }}
        onChange={(e) => {
          if (e.target.value) {
            onChange(e.target.value);
          }
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  );
};
