function decimalParts(value) {
  const match = String(value).match(/^(-?)(0|[1-9]\d*)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/)
  if (!match) throw new RangeError('Invalid monetary amount.')

  const exponent = Number(match[4] || 0)
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 1000) {
    throw new RangeError('Monetary amount is outside the supported range.')
  }
  const digits = match[2] + (match[3] || '')
  const point = match[2].length + exponent
  const integer = point <= 0 ? '0' : point >= digits.length
    ? digits + '0'.repeat(point - digits.length) : digits.slice(0, point)
  const fraction = point <= 0 ? '0'.repeat(-point) + digits : digits.slice(point)
  if (fraction.length > 100 || integer.length > 1000) {
    throw new RangeError('Monetary amount is outside the supported range.')
  }
  return { negative: match[1] === '-', integer, fraction }
}

export function isCurrencyAmount(value) {
  try {
    decimalParts(value)
    return true
  } catch (error) {
    if (error instanceof RangeError) return false
    throw error
  }
}

export function isZeroCurrency(value) {
  const { integer, fraction } = decimalParts(value)
  return /^0+$/.test(integer) && (fraction === '' || /^0+$/.test(fraction))
}

export function compareCurrency(left, right) {
  const a = decimalParts(left)
  const b = decimalParts(right)
  const scale = Math.max(a.fraction.length, b.fraction.length)
  const magnitude = (parts) => BigInt(parts.integer + parts.fraction.padEnd(scale, '0')) * (parts.negative ? -1n : 1n)
  const first = magnitude(a)
  const second = magnitude(b)
  return first === second ? 0 : first > second ? 1 : -1
}

/** Converts an amount with at most two fraction digits to exact integer paise; never uses floating point. */
export function toMinorUnits(value) {
  const { negative, integer, fraction } = decimalParts(value)
  if (fraction.replace(/0+$/, '').length > 2) throw new RangeError('Amount has more than two decimal places.')
  const minor = BigInt(integer) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2))
  return negative ? -minor : minor
}

export function fromMinorUnits(minor) {
  const negative = minor < 0n
  const absolute = negative ? -minor : minor
  const text = `${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`
  return negative ? `-${text}` : text
}

export function sumCurrency(values) {
  return fromMinorUnits(values.reduce((total, value) => total + toMinorUnits(value), 0n))
}

export function subtractCurrency(left, right) {
  return fromMinorUnits(toMinorUnits(left) - toMinorUnits(right))
}

export function absoluteCurrency(value) {
  const minor = toMinorUnits(value)
  return fromMinorUnits(minor < 0n ? -minor : minor)
}

export function negateCurrency(value) {
  return fromMinorUnits(-toMinorUnits(value))
}

export function formatCurrency(value, currency, locale) {
  const { negative, integer, fraction } = decimalParts(value)
  const defaults = new Intl.NumberFormat(locale, { style: 'currency', currency }).resolvedOptions()
  const fractionDigits = Math.max(defaults.minimumFractionDigits, fraction.length)
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })
  const integerValue = BigInt(integer)
  const signedValue = negative ? (integerValue === 0n ? -0 : -integerValue) : integerValue
  const localDigit = new Intl.NumberFormat(locale, { useGrouping: false })
  const fractionalText = fraction.padEnd(fractionDigits, '0')
    .split('').map((digit) => localDigit.format(Number(digit))).join('')
  return formatter.formatToParts(signedValue)
    .map((part) => part.type === 'fraction' ? fractionalText : part.value)
    .join('')
}
