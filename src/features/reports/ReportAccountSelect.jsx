import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { listAccounts } from '../../api/account.api.js'
import Button from '../../components/common/Button.jsx'
import Select from '../../components/common/Select.jsx'

function ReportAccountSelect({ label, value, onChange, group, required = false }) {
  const [page, setPage] = useState(0)
  const params = { ...(group ? { accountGroup: group } : {}), page, size: 20, sortBy: 'name', sortDirection: 'asc' }
  const query = useQuery({ queryKey: ['accounts', 'report-options', params], queryFn: ({ signal }) => listAccounts({ params, signal }), retry: 1 })
  const items = query.data?.items || []
  return <div className="space-y-2">
    <Select label={label} required={required} value={value} onChange={(event) => onChange(event.target.value)} disabled={query.isPending || query.isError}>
      <option value="">{required ? 'Select an account' : 'All people'}</option>
      {value && !items.some((item) => item.id === value) && <option value={value}>Selected #{value}</option>}
      {items.map((item) => <option key={item.id} value={item.id}>{item.name} · #{item.id}{item.status === 'ARCHIVED' ? ' (archived)' : ''}</option>)}
    </Select>
    {query.isError && <p role="alert" className="text-sm text-negative">{query.error.message} <button type="button" className="underline" onClick={() => void query.refetch()}>Retry</button></p>}
    {query.data && query.data.totalPages > 1 && <div className="flex items-center gap-2 text-xs text-muted">
      <Button variant="secondary" disabled={page === 0} onClick={() => setPage((old) => old - 1)}>Previous options</Button>
      <span>{page + 1} / {query.data.totalPages}</span>
      <Button variant="secondary" disabled={page + 1 >= query.data.totalPages} onClick={() => setPage((old) => old + 1)}>Next options</Button>
    </div>}
  </div>
}

export default ReportAccountSelect
