const formulaLike=/^[\t\r\n]|^[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f]*[=+@＝＋－＠-]/u;

export type CsvOptions={
  /** Prefix formula-like cells with `'` so spreadsheets keep them as text. Default true. */
  guardFormulas?:boolean;
  /** Start the document with a UTF-8 byte-order mark (for Excel). Default true. */
  bom?:boolean;
  /** End the document with a CRLF after the last row. Default true. */
  trailingNewline?:boolean;
};

function quoteCell(value:string) {
  return '"'+value.replaceAll('"','""')+'"';
}

export function quoteCsvText(value:string) {
  // Keep formula-like names and references as text when opened in a spreadsheet.
  return quoteCell(formulaLike.test(value)?"'"+value:value);
}

/** One CSV line with every cell quoted. */
export function csvRow(cells:readonly string[],{guardFormulas=true}:Pick<CsvOptions,'guardFormulas'>={}) {
  return cells.map(cell=>guardFormulas?quoteCsvText(cell):quoteCell(cell)).join(',');
}

/** Joins already-formatted CSV lines into a CRLF document. */
export function csvLines(lines:readonly string[],{bom=true,trailingNewline=true}:Omit<CsvOptions,'guardFormulas'>={}) {
  return (bom?'\ufeff':'')+lines.join('\r\n')+(trailingNewline?'\r\n':'');
}

/** A CRLF CSV document with every cell quoted. */
export function csvDocument(rows:readonly (readonly string[])[],{guardFormulas,...options}:CsvOptions={}) {
  return csvLines(rows.map(row=>csvRow(row,{guardFormulas})),options);
}
