// Wallet settlements have eight decimal places. Avoid scientific notation and
// never round a real deduction to a visible zero.
export function campaignMoney(value: number) {
  return value.toFixed(8).replace(/(\.\d{2,}?)0+$/, '$1')
}
