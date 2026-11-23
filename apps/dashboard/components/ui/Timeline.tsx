import React from 'react';
import { Check, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

interface TimelineEvent {
  title: string;
  description: string;
  time?: string;
  isCompleted: boolean;
  isActive: boolean;
}

interface TimelineProps {
  events: TimelineEvent[];
  className?: string;
}

export const Timeline: React.FC<TimelineProps> = ({ events, className }) => {
  return (
    <div className={cn('flow-root', className)}>
      <ul role="list" className="-mb-7">
        {events.map((event, eventIdx) => (
          <li key={eventIdx}>
            <div className="relative pb-7">
              {eventIdx !== events.length - 1 ? (
                <span
                  className={cn(
                    'absolute top-4 left-3.5 -ml-px h-full w-0.5',
                    event.isCompleted ? 'bg-[var(--status-success)]' : 'bg-[var(--brand-border)]',
                  )}
                  aria-hidden="true"
                />
              ) : null}
              <div className="relative flex space-x-3">
                <div>
                  <span
                    className={cn(
                      'h-7 w-7 rounded-full flex items-center justify-center ring-4 ring-[var(--brand-surface)]',
                      event.isCompleted
                        ? 'bg-[var(--status-success)] text-white'
                        : event.isActive
                          ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)]'
                          : 'bg-[var(--brand-bg)] text-[var(--brand-text-muted)] border border-[var(--brand-border)]',
                    )}
                  >
                    {event.isCompleted ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </span>
                </div>
                <div className="flex-1 min-w-0 pt-0.5 flex justify-between gap-4">
                  <div>
                    <p
                      className={cn(
                        'text-xs font-semibold',
                        event.isActive ? 'text-[var(--brand-primary-dark)]' : 'text-[var(--brand-text)]',
                      )}
                    >
                      {event.title}
                    </p>
                    <p className="text-xs text-[var(--brand-text-muted)] mt-0.5">{event.description}</p>
                  </div>
                  {event.time && (
                    <div className="text-right text-[11px] whitespace-nowrap text-[var(--brand-text-muted)] tabular-nums pt-0.5">
                      <time>{event.time}</time>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};
