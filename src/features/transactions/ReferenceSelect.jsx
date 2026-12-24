import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, Wallet } from 'lucide-react'
import Button from '../../components/common/Button.jsx'
import Select from '../../components/common/Select.jsx'
import ReferencePicker from './ReferencePicker.jsx'
import { isSelectableReference, referenceListOptions } from './referenceQueries.js'

function ReferenceSelect(props) {
  return props.variant === 'row' ? <ReferencePicker {...props} /> : <NativeReferenceSelect {...props} />
}

function NativeReferenceSelect({ label, value, onChange, onBlur, inputRef, error, group, categoryType, exclude, placeholder,
  variant, required = false, icon: Icon = Wallet }) {
  const id = useId()
  const row = variant === 'field-row'
  const [page, setPage] = useState(0)
  const query = useQuery(referenceListOptions({ group, categoryType, page }))
  const options = (query.data?.items || []).filter((item) => isSelectableReference(item, { group, categoryType, exclude }))
  const selectedIncluded = options.some((item) => item.id === value)
  const select = <Select id={id} label={row && !required ? <>{label}<span className="personal-optional"> · Optional</span></> : label}
      value={value || ''} onChange={(event) => onChange(event.target.value)} onBlur={onBlur} ref={inputRef}
      required={row && required} error={error} disabled={query.isPending || query.isError}>
      <option value="">{query.isPending ? 'Loading options…' : placeholder || `Select ${label.toLowerCase()}`}</option>
      {value && !selectedIncluded && <option value={value}>Selected #{value}</option>}
      {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </Select>
  return <div className={row ? 'personal-reference-native space-y-2' : 'space-y-2'}>
    {row ? <div className="personal-field"><Icon size={20} aria-hidden="true" />
      <div className="personal-field-content">{select}</div><ChevronDown size={18} aria-hidden="true" /></div> : select}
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
