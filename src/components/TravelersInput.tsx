import { useState, type InputHTMLAttributes } from 'react';
import { clampTravelers, MAX_TRAVELERS } from '../lib/trip';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: number;
  onChange: (travelers: number) => void;
};

/**
 * Number input for the traveler count. While typing, the field may be empty (so backspacing and
 * typing "3" gives 3, not 13); valid numbers apply right away and the field settles on blur.
 */
export function TravelersInput({ value, onChange, onBlur, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      {...rest}
      type="number"
      inputMode="numeric"
      min={1}
      max={MAX_TRAVELERS}
      value={draft ?? value}
      onChange={(e) => {
        const v = e.target.value;
        setDraft(v);
        if (v.trim() !== '' && Number.isFinite(Number(v))) onChange(clampTravelers(Number(v)));
      }}
      onBlur={(e) => {
        setDraft(null);
        onBlur?.(e);
      }}
    />
  );
}
