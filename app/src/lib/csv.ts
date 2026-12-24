/** A CSV cell: quoted when needed, and never starting with a character a spreadsheet would run as a formula. */
function csvCell(value: string | number | null | undefined) {
  if (value === null || value === undefined) return ''
  let text = String(value)
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Rows as a CSV file's text. */
export const csv = (rows: (string | number | null | undefined)[][]) => rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
