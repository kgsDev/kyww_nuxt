// utils/csv.ts
// Excel-friendly CSV: UTF-8 with BOM (so µ, –, é survive), CRLF line endings, RFC 4180 quoting.

export interface CsvColumn { key: string; label: string }

const cell = (v: any) => {
  if (v == null) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(columns: CsvColumn[], rows: Record<string, any>[]) {
  const lines = [columns.map(c => cell(c.label)).join(',')];
  for (const r of rows) lines.push(columns.map(c => cell(r[c.key])).join(','));
  return lines.join('\r\n');
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
