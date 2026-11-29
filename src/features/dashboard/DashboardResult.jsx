import Button from '../../components/common/Button.jsx'
import ErrorState from '../../components/common/ErrorState.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'

function DashboardResult({ query, label, children }) {
  if (query.isPending) {
    return <div className="space-y-4 p-6"><SkeletonLoader label={`Loading ${label}`} className="h-6 w-1/2" /><SkeletonLoader className="h-16 w-full" /></div>
  }
  if (query.isError && !query.data) {
    return <ErrorState title={`Unable to load ${label}`} description={query.error.message} onRetry={() => void query.refetch()} />
  }
  return (
    <>
      {query.isError && (
        <div role="alert" className="mx-6 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-negative-soft px-4 py-3 text-sm text-negative">
          <span>Could not refresh {label}. Showing the last available data.</span>
          <Button variant="secondary" onClick={() => void query.refetch()}>Retry</Button>
        </div>
      )}
      {children(query.data)}
    </>
  )
}

export default DashboardResult
