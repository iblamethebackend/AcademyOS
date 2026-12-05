const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

/** Format an amount held in paise as rupees with two decimals, e.g. 125000 -> "₹1,250.00". */
export function formatInr(paise: number) {
  return inr.format(paise / 100);
}
