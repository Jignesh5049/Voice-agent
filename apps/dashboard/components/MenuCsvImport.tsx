'use client';

import React, { useState } from 'react';
import { menuService, type ImportPlan } from '@/services/menu';
import { toast } from '@/hooks/use-toast';
import { formatPrice } from '@/lib/utils';

const SAMPLE = `category,name,price,description,available,imageUrl
Starters & Tandoor,Paneer Tikka,280.00,Cottage cheese marinated in spiced hung curd and roasted in clay tandoor,true,
Non-Veg Main Course,Butter Chicken (Murgh Makhani),380.00,Tandoor-roasted chicken simmered in creamy tomato butter gravy,true,
Indian Breads (Tandoor),Garlic Naan,80.00,Soft tandoori flatbread brushed with roasted garlic butter,true,`;

interface Props {
  onImported?: () => void;
}

export function MenuCsvImport({ onImported }: Props) {
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setCsv('');
    setFileName('');
    setPlan(null);
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsv(text);
    setFileName(file.name);
    setPlan(null);
  };

  const preview = async () => {
    if (!csv.trim()) return;
    setBusy(true);
    try {
      setPlan(await menuService.importMenuCsv(csv, true));
    } catch (err) {
      toast('Could not read that file', {
        description: err instanceof Error ? err.message : 'The server rejected the CSV.',
        type: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    setBusy(true);
    try {
      const result = await menuService.importMenuCsv(csv, false);
      const { create, update, failed } = result.summary;
      toast('Menu imported', {
        description:
          `${create} added, ${update} updated` + (failed > 0 ? `, ${failed} skipped` : '') + '.',
        type: failed > 0 ? 'warning' : 'success',
      });
      setPlan(result);
      onImported?.();
      if (failed === 0) reset();
    } catch (err) {
      toast('Import failed', {
        description: err instanceof Error ? err.message : 'Nothing was changed.',
        type: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const badge = (action: string) =>
    action === 'create'
      ? 'bg-[var(--status-success-bg)] text-[var(--status-success)] border border-[var(--status-success-border)]'
      : action === 'update'
        ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border border-[var(--status-warning-border)]'
        : 'bg-[var(--brand-bg)] text-[var(--brand-text-muted)] border border-[var(--brand-border)]';

  return (
    <div className="space-y-4 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-surface)] p-5 shadow-[var(--shadow-card)]">
      <div>
        <h3 className="font-heading text-sm font-semibold text-[var(--brand-text)]">Import menu from CSV</h3>
        <p className="text-xs text-[var(--brand-text-muted)] mt-1">
          Header row required: <code className="px-1 py-0.5 rounded bg-[var(--brand-bg)]">category, name, price</code>. Optional:{' '}
          <code className="px-1 py-0.5 rounded bg-[var(--brand-bg)]">description, available, imageUrl</code>. New categories are created automatically.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={handleFile}
          className="text-xs text-[var(--brand-text-muted)] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[var(--brand-border)] file:bg-[var(--brand-bg)] file:text-xs file:font-medium file:text-[var(--brand-text)] cursor-pointer"
          disabled={busy}
        />
        <button
          type="button"
          onClick={preview}
          disabled={!csv.trim() || busy}
          className="rounded-lg bg-[var(--brand-primary-dark)] px-3.5 py-2 text-xs font-medium text-white disabled:opacity-40 cursor-pointer transition-opacity"
        >
          {busy && !plan ? 'Checking…' : 'Dry run (preview only)'}
        </button>
        <button
          type="button"
          onClick={() => {
            setCsv(SAMPLE);
            setFileName('sample.csv');
            setPlan(null);
          }}
          className="text-xs font-medium text-[var(--brand-primary)] hover:underline cursor-pointer"
        >
          Load sample CSV
        </button>
      </div>

      {fileName && <p className="text-xs text-[var(--brand-text-muted)]">Loaded file: {fileName}</p>}

      {plan && (
        <div className="space-y-3">
          {plan.applied ? (
            <div className="rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3.5 py-2.5 text-xs text-[var(--status-success)]">
              <strong>Imported.</strong> Changes are live and synced across ordering channels.
            </div>
          ) : (
            <div className="rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3.5 py-2.5 text-xs text-[var(--status-info)]">
              <strong>Preview only — nothing has been saved yet.</strong> Review the plan below before applying.
            </div>
          )}

          <div className="flex flex-wrap gap-4 text-xs text-[var(--brand-text)] tabular-nums">
            <span>
              <strong>{plan.summary.create}</strong> to add
            </span>
            <span>
              <strong>{plan.summary.update}</strong> to update
            </span>
            <span>
              <strong>{plan.summary.unchanged}</strong> unchanged
            </span>
            {plan.summary.failed > 0 && (
              <span className="text-[var(--status-danger)]">
                <strong>{plan.summary.failed}</strong> with errors
              </span>
            )}
          </div>

          {plan.categoriesToCreate.length > 0 && (
            <p className="text-xs text-[var(--brand-text-muted)]">
              New categories: {plan.categoriesToCreate.join(', ')}
            </p>
          )}

          {plan.errors.length > 0 && (
            <div className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3">
              <p className="mb-1 text-xs font-semibold text-[var(--status-danger)]">
                These rows will be skipped:
              </p>
              <ul className="space-y-0.5 text-xs text-[var(--status-danger)]">
                {plan.errors.map((e, i) => (
                  <li key={i}>
                    Line {e.line}
                    {e.column ? ` (${e.column})` : ''}: {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="max-h-64 overflow-auto rounded-lg border border-[var(--brand-border)]">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-[var(--brand-bg)] text-left text-[var(--brand-text-muted)] border-b border-[var(--brand-border)]">
                <tr>
                  <th className="p-2.5 font-medium">Line</th>
                  <th className="p-2.5 font-medium">Action</th>
                  <th className="p-2.5 font-medium">Category</th>
                  <th className="p-2.5 font-medium">Item</th>
                  <th className="p-2.5 font-medium">Price</th>
                  <th className="p-2.5 font-medium">Changes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--brand-border)]">
                {plan.rows.map((r) => (
                  <tr key={r.line} className="hover:bg-[var(--brand-bg)]/40">
                    <td className="p-2.5 text-[var(--brand-text-muted)] tabular-nums">{r.line}</td>
                    <td className="p-2.5">
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${badge(r.action)}`}>
                        {r.action}
                      </span>
                    </td>
                    <td className="p-2.5 text-[var(--brand-text)]">
                      {r.category}
                      {r.createsCategory && (
                        <span className="ml-1 text-[11px] text-[var(--status-success)]">(new)</span>
                      )}
                    </td>
                    <td className="p-2.5 font-medium text-[var(--brand-text)]">{r.name}</td>
                    <td className="p-2.5 tabular-nums">{formatPrice(r.price)}</td>
                    <td className="p-2.5 text-[var(--brand-text-muted)]">{r.changes.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!plan.applied && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={apply}
                disabled={busy || plan.summary.create + plan.summary.update === 0}
                className="rounded-lg bg-[var(--brand-primary)] px-3.5 py-2 text-xs font-medium text-[var(--brand-on-primary)] hover:bg-[var(--brand-primary-dark)] disabled:opacity-40 cursor-pointer transition-colors"
              >
                {busy ? 'Importing…' : `Apply ${plan.summary.create + plan.summary.update} change(s)`}
              </button>
              <button
                type="button"
                onClick={reset}
                className="text-xs font-medium text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] underline cursor-pointer"
              >
                Cancel
              </button>
              {plan.summary.create + plan.summary.update === 0 && (
                <span className="text-xs text-[var(--brand-text-muted)]">Nothing to change.</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
