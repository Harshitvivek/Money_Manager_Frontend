import Button from './Button.jsx'

function Pagination({ page, pageCount, onPageChange }) {
  if (pageCount === 0) return null

  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted">Page {page} of {pageCount}</p>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => onPageChange(page - 1)} disabled={page <= 1}>Previous</Button>
        <Button variant="secondary" onClick={() => onPageChange(page + 1)} disabled={page >= pageCount}>Next</Button>
      </div>
    </nav>
  )
}

export default Pagination
