import { cx } from './styles.js'

function Card({ children, className, ...props }) {
  return <div className={cx('rounded-panel border border-line bg-surface shadow-panel', className)} {...props}>{children}</div>
}

export default Card
