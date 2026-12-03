import { cx } from './styles.js'
import { formatCurrency } from '../../utils/currency.js'

function AmountDisplay({ amount, currency, locale, className, tone = 'auto' }) {
  if (amount == null) return <span className={className}>—</span>

  const formatted = formatCurrency(amount, currency, locale)
  const positive = tone === 'positive' || (tone === 'auto' && amount > 0)
  const negative = tone === 'negative' || (tone === 'auto' && amount < 0)
  return <span data-amount-tone={positive ? 'positive' : negative ? 'negative' : undefined}
    className={cx('tabular-nums', positive && 'text-brand', negative && 'text-negative', className)}>{formatted}</span>
}

export default AmountDisplay
