// CSV reading and writing: quoted fields, line breaks inside quotes, a leading byte-order mark.
export function parseCsv(source) {
  const rows = [];
  let row = [], field = "", quoted = false;
  const text = source.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') { field += '"'; i += 1; }
      else quoted = false;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += char;
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  const [head, ...body] = rows.filter((each) => each.some((cell) => cell.trim() !== ""));
  if (!head) return [];
  const names = head.map((name) => name.trim().toLowerCase());
  return body.map((cells) => Object.fromEntries(names.map((name, i) => [name, (cells[i] ?? "").trim()])));
}

// A cell that starts like a formula gets a leading apostrophe, so a spreadsheet shows it instead of running it.
const cell = (value) => {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
export const toCsv = (head, rows) => `\uFEFF${[head, ...rows].map((row) => row.map(cell).join(",")).join("\n")}\n`;
