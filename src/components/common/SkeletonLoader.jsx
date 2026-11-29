import { cx } from './styles.js'

function SkeletonLoader({ className, label = 'Loading content' }) {
  return (
    <span role="status" className="block">
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className={cx('block h-4 animate-pulse rounded-lg bg-line motion-reduce:animate-none', className)} />
    </span>
  )
}

export default SkeletonLoader
