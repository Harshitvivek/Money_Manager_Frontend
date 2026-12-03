import { cx } from './styles.js'

const variants = {
  neutral: 'bg-canvas text-muted',
  positive: 'bg-brand-soft text-brand-dark',
  negative: 'bg-negative-soft text-negative',
}

function Badge({ children, variant = 'neutral', className, ...props }) {
  return <span data-variant={variant} className={cx('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium', variants[variant], className)} {...props}>{children}</span>
}

export default Badge
