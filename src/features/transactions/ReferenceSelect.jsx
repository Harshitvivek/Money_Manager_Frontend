import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { listAccounts } from '../../api/account.api.js'
import Button from '../../components/common/Button.jsx'
import Select from '../../components/common/Select.jsx'
import { activeCategoryOptions } from '../categories/categoryQueries.js'

function ReferenceSelect({ label, value, onChange, error, group, categoryType, exclude, placeholder }) {
  const [page, setPage] = useState(0)
  const params = { accountGroup: group, status: 'ACTIVE', page, size: 20, sortBy: 'name', sortDirection: 'asc' }
  const accounts = useQuery({
    queryKey: ['accounts', 'selectable', params],
    queryFn: ({ signal }) => listAccounts({ params, signal }),
    enabled: Boolean(group), retry: 1,
  })
  const categories = useQuery({
    ...activeCategoryOptions(categoryType || 'INCOME', page),
    enabled: Boolean(categoryType),
  })
  const query = group ? accounts : categories
  const options = (query.data?.items || []).filter((item) =>
    item.id !== exclude && item.status === 'ACTIVE' && (group ? item.accountGroup === group : item.type === categoryType))
  const selectedIncluded = options.some((item) => item.id === value)
  return <div className="space-y-2">
    <Select label={label} value={value || ''} onChange={(event) => onChange(event.target.value)} error={error} disabled={query.isPending || query.isError}>
      <option value="">{query.isPending ? 'Loading options…' : placeholder || `Select ${label.toLowerCase()}`}</option>
      {value && !selectedIncluded && <option value={value}>Selected #{value}</option>}
      {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </Select>
    {query.isError && <p role="alert" className="text-sm text-negative">{query.error.message} <button type="button" className="underline" onClick={() => void query.refetch()}>Retry</button></p>}
    {query.isSuccess && options.length === 0 && <p role="status" className="text-xs text-muted">No available {group === 'PERSON' ? 'person accounts' : group ? 'money accounts' : 'categories'} on this page.</p>}
    {query.data && query.data.totalPages > 1 && <div className="flex items-center gap-2 text-xs text-muted">
      <Button variant="secondary" disabled={page === 0} onClick={() => setPage((old) => old - 1)}>Previous options</Button>
      <span>{page + 1} / {query.data.totalPages}</span>
      <Button variant="secondary" disabled={page + 1 >= query.data.totalPages} onClick={() => setPage((old) => old + 1)}>Next options</Button>
    </div>}
  </div>
}

export default ReferenceSelect
