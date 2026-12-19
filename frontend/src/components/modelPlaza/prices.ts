const decimal = new Intl.NumberFormat('en-US', {
  useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2
})
const significant = new Intl.NumberFormat('en-US', {
  useGrouping: false, minimumSignificantDigits: 2, maximumSignificantDigits: 2
})

export function formatPlazaPrice(amount: number, precision: 'decimal' | 'significant' = 'decimal') {
  // Strip floating-point noise from currency and per-million conversions before rounding.
  const value = Number(amount.toPrecision(14))
  return (precision === 'significant' || (value !== 0 && Math.abs(value) < 0.01) ? significant : decimal).format(value)
}

// Preserve more precise rates so distinct filter values never get the same label.
export function formatPlazaRate(rate: number) {
  return Number(rate.toFixed(2)) === rate ? rate.toFixed(2) : String(rate)
}
