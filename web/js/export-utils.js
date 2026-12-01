export function toTaiwanDateTimeStr(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  const tw = new Date(d.getTime() + 8 * 60 * 60 * 1000);
  const yyyy = tw.getUTCFullYear();
  const MM = String(tw.getUTCMonth() + 1).padStart(2, '0');
  const DD = String(tw.getUTCDate()).padStart(2, '0');
  const HH = String(tw.getUTCHours()).padStart(2, '0');
  const mm = String(tw.getUTCMinutes()).padStart(2, '0');
  const SS = String(tw.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}/${MM}/${DD} ${HH}:${mm}:${SS}`;
}

export function downloadExcelCsv(filename, rows, dateColumns = []) {
  if (!rows || rows.length === 0) {
    alert('目前沒有可匯出的資料');
    return;
  }
  const headers = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  const lines = rows.map((r) => {
    const copy = { ...r };
    for (const col of dateColumns) {
      if (col in copy) {
        copy[col] = toTaiwanDateTimeStr(copy[col]);
      }
    }
    return headers.map((h) => esc(copy[h])).join(',');
  });

  const csv = '\uFEFF' + [headers.map(esc).join(','), ...lines].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
