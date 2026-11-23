'use client';

import React, { useState, useEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
}

interface DropdownProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: DropdownOption<T>[];
  icon?: React.ComponentType<{ className?: string }>;
  prefix?: string;
  className?: string;
}

export function Dropdown<T extends string = string>({
  value,
  onChange,
  options,
  icon: Icon,
  prefix,
  className,
}: DropdownProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const selectedOption = options.find((o) => o.value === value) || options[0];

  const handleSelect = (val: T) => {
    onChange(val);
    setIsOpen(false);
  };

  return (
    <div className={cn('relative inline-block text-left', className)} ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs bg-[var(--brand-surface)] hover:bg-[var(--brand-bg)]/60 border border-[var(--brand-border)] rounded-lg font-medium text-[var(--brand-text)] transition-colors cursor-pointer min-w-[136px]"
      >
        <div className="flex items-center gap-1.5 truncate">
          {Icon && <Icon className="h-3.5 w-3.5 text-[var(--brand-text-muted)] shrink-0" />}
          {prefix && <span className="text-[var(--brand-text-muted)] font-normal">{prefix}</span>}
          <span className="truncate">{selectedOption?.label}</span>
        </div>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 text-[var(--brand-text-muted)] transition-transform shrink-0',
            isOpen && 'rotate-180',
          )}
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-1.5 z-40 w-48 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl shadow-[var(--shadow-elevated)] py-1 overflow-hidden animate-fade-in">
          <div className="max-h-60 overflow-y-auto divide-y divide-[var(--brand-border)]/45">
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelect(opt.value)}
                  className={cn(
                    'w-full text-left px-3 py-2 text-xs font-medium transition-colors flex items-center justify-between cursor-pointer',
                    isSelected
                      ? 'bg-[color-mix(in_srgb,var(--brand-primary)_10%,transparent)] text-[var(--brand-primary-dark)]'
                      : 'text-[var(--brand-text)] hover:bg-[var(--brand-bg)]/70',
                  )}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-[var(--brand-primary)] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
