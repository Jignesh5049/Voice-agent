'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

interface TimePickerProps {
  value: string; // "HH:mm" format (24-hour)
  onChange: (newValue: string) => void;
}

export const TimePicker: React.FC<TimePickerProps> = ({ value, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const hoursRef = useRef<HTMLDivElement>(null);
  const minutesRef = useRef<HTMLDivElement>(null);

  const parse24h = (val: string) => {
    if (!val) return { hour: '12', minute: '00', period: 'AM' };
    const [hStr, mStr] = val.split(':');
    let h = parseInt(hStr, 10) || 0;
    const m = mStr || '00';
    const period = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    h = h ? h : 12;
    return { hour: String(h), minute: m, period };
  };

  const { hour, minute, period } = parse24h(value);

  const to24h = (h12: string, min: string, pmAm: string) => {
    let h = parseInt(h12, 10) || 12;
    if (pmAm === 'PM' && h !== 12) h += 12;
    if (pmAm === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${min.padStart(2, '0')}`;
  };

  const handleSelect = (newHour: string, newMinute: string, newPeriod: string) => {
    onChange(to24h(newHour, newMinute, newPeriod));
  };

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        if (hoursRef.current) {
          const activeHour = hoursRef.current.querySelector('[data-active="true"]');
          if (activeHour) activeHour.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
        }
        if (minutesRef.current) {
          const activeMinute = minutesRef.current.querySelector('[data-active="true"]');
          if (activeMinute) activeMinute.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
        }
      }, 40);
    }
  }, [isOpen]);

  const hoursArray = Array.from({ length: 12 }, (_, i) => String(i + 1));
  const minutesArray = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

  return (
    <div className="relative inline-block text-left" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between w-28 border border-[var(--brand-border)] hover:border-[var(--brand-primary)] rounded-lg bg-[var(--brand-surface)] px-2.5 py-1.5 font-medium text-xs text-[var(--brand-text)] tabular-nums transition-colors cursor-pointer"
      >
        <Clock className="w-3.5 h-3.5 text-[var(--brand-primary)] mr-1.5 shrink-0" />
        <span>{`${hour}:${minute} ${period}`}</span>
      </button>

      {isOpen && (
        <div className="absolute left-0 mt-1.5 z-50 w-60 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl shadow-[var(--shadow-elevated)] p-3 flex flex-col space-y-2 animate-fade-in">
          <div className="text-xs font-medium text-[var(--brand-text-muted)] px-1">Select time</div>
          <div className="grid grid-cols-3 gap-1 border border-[var(--brand-border)] bg-[var(--brand-bg)]/50 rounded-lg p-1 h-44">
            <div
              ref={hoursRef}
              className="overflow-y-auto space-y-0.5 select-none flex flex-col no-scrollbar"
            >
              {hoursArray.map((h) => {
                const isActive = h === hour;
                return (
                  <button
                    key={h}
                    type="button"
                    data-active={isActive}
                    onClick={() => handleSelect(h, minute, period)}
                    className={cn(
                      'py-1.5 px-2 rounded-md text-xs font-medium text-center tabular-nums transition-colors cursor-pointer',
                      isActive
                        ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)]'
                        : 'text-[var(--brand-text)] hover:bg-[var(--brand-surface)]',
                    )}
                  >
                    {h}
                  </button>
                );
              })}
            </div>

            <div
              ref={minutesRef}
              className="overflow-y-auto space-y-0.5 select-none flex flex-col border-x border-[var(--brand-border)]/70 px-0.5 no-scrollbar"
            >
              {minutesArray.map((m) => {
                const isActive = m === minute;
                return (
                  <button
                    key={m}
                    type="button"
                    data-active={isActive}
                    onClick={() => handleSelect(hour, m, period)}
                    className={cn(
                      'py-1.5 px-2 rounded-md text-xs font-medium text-center tabular-nums transition-colors cursor-pointer',
                      isActive
                        ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)]'
                        : 'text-[var(--brand-text)] hover:bg-[var(--brand-surface)]',
                    )}
                  >
                    {m}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col justify-center space-y-1.5 px-1">
              {['AM', 'PM'].map((p) => {
                const isActive = p === period;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleSelect(hour, minute, p)}
                    className={cn(
                      'py-2 rounded-md text-xs font-semibold text-center transition-colors border cursor-pointer',
                      isActive
                        ? 'bg-[var(--brand-primary-dark)] text-[var(--brand-on-dark)] border-[var(--brand-primary-dark)]'
                        : 'bg-[var(--brand-surface)] text-[var(--brand-text-muted)] border-[var(--brand-border)] hover:text-[var(--brand-text)]',
                    )}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="w-full py-1.5 bg-[var(--brand-primary)] text-[var(--brand-on-primary)] font-medium rounded-lg text-xs hover:bg-[var(--brand-primary-dark)] transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
};
