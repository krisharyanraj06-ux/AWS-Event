import { useState, type KeyboardEvent } from 'react';
import { Star } from 'lucide-react';
import { getRatingLabel, RATING_LABELS } from '../utils/feedback';

interface StarRatingInputProps {
  id: string;
  label: string;
  hint?: string;
  value: number;
  onChange: (rating: number) => void;
  error?: string;
  required?: boolean;
  disabled?: boolean;
}

const STARS = [1, 2, 3, 4, 5] as const;

export function StarRatingInput({
  id,
  label,
  hint,
  value,
  onChange,
  error,
  required = true,
  disabled = false,
}: StarRatingInputProps) {
  const [hovered, setHovered] = useState<number>(0);
  const displayValue = hovered > 0 ? hovered : value;
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const readoutText =
    displayValue > 0 ? `${displayValue}/5 · ${getRatingLabel(displayValue)}` : 'Not rated';
  const readoutTone = displayValue > 0 ? 'text-purple-200' : 'text-zinc-500';

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentStar: number) => {
    if (disabled) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onChange(Math.min(5, (value || currentStar) + 1));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onChange(Math.max(1, (value || currentStar) - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(1);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(5);
    }
  };

  return (
    <div className="space-y-2 min-w-0">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4 min-w-0">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <div id={labelId} className="text-sm font-medium text-zinc-100">
              {label} {required && <span className="text-[#A855F7]">*</span>}
            </div>
            {/* Mobile compact readout next to label keeps 5 x 44px stars overflow-free */}
            <span
              className={`sm:hidden text-xs font-medium tabular-nums whitespace-nowrap shrink-0 ${readoutTone}`}
            >
              {readoutText}
            </span>
          </div>
          {hint && <p className="mt-0.5 text-xs text-zinc-400">{hint}</p>}
        </div>

        <div className="flex items-center sm:justify-end gap-3 shrink-0">
          <div
            role="radiogroup"
            aria-labelledby={labelId}
            aria-required={required}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            onMouseLeave={() => setHovered(0)}
            className="inline-flex items-center -ml-2 sm:ml-0 gap-0.5"
          >
            {STARS.map((star) => {
              const filled = star <= displayValue;
              const isSelected = value === star;
              return (
                <button
                  key={star}
                  type="button"
                  role="radio"
                  disabled={disabled}
                  aria-checked={isSelected}
                  aria-label={`${label}: ${star} of 5 stars (${RATING_LABELS[star]})`}
                  onClick={() => onChange(star)}
                  onMouseEnter={() => {
                    if (!disabled) setHovered(star);
                  }}
                  onKeyDown={(e) => handleKeyDown(e, star)}
                  className="group inline-flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-lg transition-transform duration-150 hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#A855F7] disabled:opacity-50"
                >
                  <Star
                    className={`h-5 w-5 transition-colors duration-150 ${
                      filled
                        ? 'fill-[#A855F7] text-[#C084FC]'
                        : 'fill-transparent text-zinc-600 group-hover:text-zinc-400'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>

          <span
            className={`hidden sm:inline min-w-[6.75rem] text-right text-xs font-medium tabular-nums whitespace-nowrap ${readoutTone}`}
          >
            {readoutText}
          </span>
        </div>
      </div>

      {error && (
        <p id={errorId} role="alert" className="text-xs text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}
