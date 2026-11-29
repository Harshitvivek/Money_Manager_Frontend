import { LoaderCircle } from 'lucide-react'
import { cx } from './styles.js'

function LoadingSpinner({ label = 'Loading', className }) {
  return (
    <span role="status" className={cx('inline-flex items-center text-brand', className)}>
      <LoaderCircle size={22} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  )
}

export default LoadingSpinner
