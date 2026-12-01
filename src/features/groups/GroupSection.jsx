import Pagination from '../../components/common/Pagination.jsx'

export function SectionHeader({ title, description, action }) {
  return <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
    <div><h2 className="text-lg font-semibold text-ink">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}</div>
    {action}
  </div>
}

/** Backend pages are 0-based; the shared Pagination control is 1-based. */
export function PageControls({ data, page, onPageChange }) {
  if (data.totalPages <= 1) return null
  return <div className="border-t border-line px-5 py-4 sm:px-6">
    <Pagination page={page + 1} pageCount={data.totalPages} onPageChange={(next) => onPageChange(next - 1)} />
  </div>
}
