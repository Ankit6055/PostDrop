// Text from a caption could start a formula where the file is opened, so those
// get an apostrophe in front, which spreadsheets take as "this is text".
const cell = (x: string | number | null) => {
  if (typeof x === 'number') return String(x)
  const text = (x ?? '').replace(/^(?=\s*[=+\-@\t\r])/, "'")
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}
export const csv = (rows: (string | number | null)[][]) =>
  rows.map((row) => row.map(cell).join()).join('\r\n')
