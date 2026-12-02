const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

export function isValidEmail(email) {
  return EMAIL_PATTERN.test(normalizeEmail(email));
}

export function validateSubscriber(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) input = {};
  const name = String(input.name ?? "").trim();
  const email = normalizeEmail(input.email);
  const tag = String(input.tag ?? "").trim();

  if (!email || !isValidEmail(email)) {
    return { valid: false, error: "Enter a valid email address." };
  }
  if (name.length > 120 || tag.length > 80) {
    return { valid: false, error: "Name must be 120 characters or fewer and tag 80 characters or fewer." };
  }

  return { valid: true, subscriber: { name, email, tag } };
}

export function filterDuplicates(rows, existingEmails = []) {
  const seen = new Set(existingEmails.map(normalizeEmail));
  const unique = [];
  let duplicates = 0;
  for (const row of rows) {
    const email = normalizeEmail(row.email);
    if (seen.has(email)) {
      duplicates += 1;
    } else {
      seen.add(email);
      unique.push(row);
    }
  }
  return { unique, duplicates };
}

export function parseCsvRows(csv) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const input = String(csv ?? "").replace(/^\uFEFF/, "");

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (character === "\n" || character === "\r") {
      row.push(cell.trim());
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      cell = "";
      if (character === "\r" && input[index + 1] === "\n") index += 1;
    } else {
      cell += character;
    }
  }

  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  row.push(cell.trim());
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}

export function parseCsv(csv) {
  const rows = parseCsvRows(csv);
  if (!rows.length) return { valid: [], invalid: [] };

  const firstRow = rows[0].map((cell) => cell.toLowerCase());
  const hasHeader =
    firstRow.length >= 2 && firstRow[0] === "name" && firstRow[1] === "email";
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const valid = [];
  const invalid = [];

  dataRows.forEach((columns, index) => {
    const [name = "", email = "", tag = ""] = columns;
    const checked = validateSubscriber({ name, email, tag });
    if (!checked.valid) {
      invalid.push({ row: index + (hasHeader ? 2 : 1), error: checked.error });
    } else {
      valid.push(checked.subscriber);
    }
  });
  return { valid, invalid };
}
