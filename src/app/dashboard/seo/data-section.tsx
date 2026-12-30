import type { ReactNode } from "react";

export type Column = { label: string; numeric?: boolean };

type DataSectionProps = {
  title: string;
  notes: string[];
  columns: Column[];
  rows: { key: string; cells: ReactNode[] }[];
  emptyMessage: string;
};

export const DataSection = ({ title, notes, columns, rows, emptyMessage }: DataSectionProps) => (
  <section className="card mb-8">
    <h2 className="font-display mb-2 text-xl font-semibold tracking-tight">{title}</h2>
    {notes.map((note) => (
      <p key={note} className="muted mb-1 text-sm">
        {note}
      </p>
    ))}
    {rows.length > 0 ? (
      <div className="mt-3 overflow-x-auto print:overflow-visible">
        <table className="w-full text-sm">
          <thead className="border-b border-forest/20 text-xs uppercase tracking-wider text-forest/70">
            <tr>
              {columns.map(({ label, numeric }) => (
                <th key={label} className={`px-2 py-2 ${numeric ? "text-right" : "text-left"}`}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, cells }) => (
              <tr key={key} className="break-inside-avoid border-b border-forest/10 align-top hover:bg-forest/5">
                {cells.map((cell, index) => (
                  <td
                    key={columns[index]!.label}
                    className={`px-2 py-3 ${columns[index]!.numeric ? "text-right tabular-nums" : "break-words"}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <p className="muted mt-3">{emptyMessage}</p>
    )}
  </section>
);
