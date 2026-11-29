import { cx } from './styles.js'

function Table({ children, caption, className, ...props }) {
  return (
    <div className="w-full overflow-x-auto rounded-panel border border-line">
      <table className={cx('w-full min-w-max border-collapse text-left text-sm', className)} {...props}>
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  )
}

export default Table
