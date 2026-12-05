const formulaLike=/^[\t\r\n]|^[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f]*[=+@＝＋－＠-]/u;

export function quoteCsvText(value:string) {
  // Keep formula-like names and references as text when opened in a spreadsheet.
  const text=formulaLike.test(value)?"'"+value:value;
  return '"'+text.replaceAll('"','""')+'"';
}
