/** Quotes a value, and stops spreadsheets from running it as a formula. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function readersCsv(
  rows: { email: string; confirmedAt: number; leaveUrl: string }[]
): string {
  return `${[
    'email,confirmed,leave_link',
    ...rows.map((row) =>
      [
        row.email,
        new Date(row.confirmedAt).toISOString().slice(0, 10),
        row.leaveUrl
      ]
        .map(csvCell)
        .join(',')
    )
  ].join('\r\n')}\r\n`;
}
