import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Button from '../../components/common/Button.jsx'
import Input from '../../components/common/Input.jsx'
import Select from '../../components/common/Select.jsx'
import { useDebounced } from './useDebounced.js'

export default function PagedOptionSelect({ label, value, onChange, query, itemLabel, emptyLabel,
  hint, error, selectedOption, filterItem }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [chosen, setChosen] = useState(null)
  const term = useDebounced(search.trim(), 300)
  const result = useQuery(query({ page, search: term }))
  const items = (result.data?.items ?? []).filter((item) => !filterItem || filterItem(item))
  const selected = items.find((item) => String(item.id) === String(value))
    ?? (String(chosen?.id) === String(value) ? chosen : null)
    ?? (String(selectedOption?.id) === String(value) ? selectedOption : null)
  return <div className="space-y-2">
    <Input label={`Search ${label.toLowerCase()}`} type="search" value={search} maxLength={100}
      onChange={(event) => { setSearch(event.target.value); setPage(0) }} />
    <Select label={label} value={value ?? ''} hint={hint} error={error} onChange={(event) => {
      setChosen(items.find((item) => String(item.id) === event.target.value) ?? null)
      onChange(event.target.value, event)
    }}>
      <option value="">{emptyLabel}</option>
      {value && !items.some((item) => String(item.id) === String(value)) &&
        <option value={value}>{selected ? itemLabel(selected) : `Selected #${value}`}</option>}
      {items.map((item) => <option key={item.id} value={item.id}>{itemLabel(item)}</option>)}
    </Select>
    {result.isFetching && <p role="status" className="text-sm text-muted">Loading options…</p>}
    {result.isError && <p role="alert" className="text-sm text-negative">Options could not be loaded.
      <button type="button" className="ml-1 underline" onClick={() => void result.refetch()}>Retry</button></p>}
    {result.data && <div className="flex flex-wrap items-center gap-2 text-sm">
      <Button variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous options</Button>
      <span aria-live="polite">Page {page + 1} of {Math.max(result.data.totalPages, 1)}</span>
      <Button variant="ghost" disabled={page + 1 >= result.data.totalPages} onClick={() => setPage(page + 1)}>Next options</Button>
      {items.length === 0 && <span className="text-muted">No matching options.</span>}
    </div>}
  </div>
}
