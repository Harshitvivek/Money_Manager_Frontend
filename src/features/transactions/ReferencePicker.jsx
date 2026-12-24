import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, useIsPresent } from 'motion/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useBlocker } from 'react-router-dom'
import { Check, ChevronDown, Search, Wallet } from 'lucide-react'
import { getAccount } from '../../api/account.api.js'
import { getCategory } from '../../api/category.api.js'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import { accountKeys } from '../accounts/accountKeys.js'
import { categoryKeys } from '../categories/categoryQueries.js'
import { isSelectableReference, referenceListOptions } from './referenceQueries.js'

function PickerSurface({ label, onClose, children }) {
  const present = useIsPresent()
  const blocker = useBlocker(({ historyAction }) => present && historyAction === 'POP')
  useEffect(() => {
    if (blocker.state === 'blocked') {
      blocker.reset()
      onClose()
    }
  }, [blocker, onClose])
  return createPortal(<Modal open onClose={onClose} title={label} sheet fitViewport className="personal-reference-picker"
    footer={<button type="button" className="personal-picker-cancel" onClick={onClose}>Cancel</button>}>
    {children}
  </Modal>, document.body)
}

function ReferencePicker({ label, value, onChange, onBlur, inputRef, error, group, categoryType, exclude,
  placeholder, required = false, icon: Icon = Wallet }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const trigger = useRef(null)
  const scroll = useRef(null)
  const client = useQueryClient()
  useEffect(() => {
    if (!open && scroll.current?.element.isConnected) scroll.current.element.scrollTop = scroll.current.top
  }, [open])
  const id = useId()
  const account = Boolean(group)
  const options = useQuery({
    ...referenceListOptions({ group, categoryType, page, search }),
    enabled: open, staleTime: 30_000,
  })
  const selected = useQuery({
    queryKey: account ? accountKeys.detail(value) : categoryKeys.detail(value),
    queryFn: ({ signal }) => account ? getAccount(value, { signal }) : getCategory(value, { signal }),
    enabled: Boolean(value), staleTime: 30_000, retry: 1,
  })
  const items = (options.data?.items || []).filter((item) => isSelectableReference(item, { group, categoryType, exclude }))
  const selectedItem = selected.data || items.find((item) => item.id === value)
  const selectedName = selectedItem?.name || `${account ? 'Account' : 'Category'} #${value}`
  const selectionOutsideResults = value && !items.some((item) => item.id === value)
  const close = () => {
    setOpen(false)
    onBlur?.()
  }
  const choose = (next) => {
    if (next !== value) {
      const item = items.find((option) => option.id === next)
      if (item) client.setQueryData(account ? accountKeys.detail(next) : categoryKeys.detail(next), item)
      onChange(next)
    }
    close()
  }
  return <div className="personal-reference">
    <button type="button" ref={(node) => { trigger.current = node; inputRef?.(node) }}
      className="personal-field personal-picker-trigger" aria-haspopup="dialog" aria-expanded={open}
      aria-invalid={Boolean(error)} aria-describedby={error || selected.isError ? `${id}-error` : undefined}
      onBlur={onBlur} onClick={() => {
        const element = trigger.current.closest('.modal-body')
        scroll.current = element ? { element, top: element.scrollTop } : null
        setSearch(''); setPage(0); setOpen(true)
      }}>
      <Icon size={20} aria-hidden="true" />
      <span className="personal-field-content">
        <span className="personal-label">{label}{!required && <span className="personal-optional"> · Optional</span>}</span>
        <span className={value ? '' : 'personal-placeholder'}>{value
          ? selectedName
          : placeholder || `Choose ${account ? 'an account' : 'a category'}`}</span>
      </span>
      <ChevronDown size={18} aria-hidden="true" />
    </button>
    {(error || selected.isError) && <p id={`${id}-error`} role="alert" className="personal-error">
      {error || selected.error.message}
      {selected.isError && <button type="button" onClick={() => void selected.refetch()}>Retry selection</button>}
    </p>}
    <AnimatePresence onExitComplete={() => {
      trigger.current?.focus({ preventScroll: true })
      if (scroll.current?.element.isConnected) scroll.current.element.scrollTop = scroll.current.top
    }}>
    {open && <PickerSurface key="picker" label={label} onClose={close}>
      <div className="personal-picker-search"><Search size={18} aria-hidden="true" />
        <Input label={account ? 'Search accounts' : 'Search categories'} placeholder={account ? 'Search accounts' : 'Search categories'}
          type="search" autoFocus value={search} onChange={(event) => { setSearch(event.target.value); setPage(0) }}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation() } }} />
      </div>
      {selectionOutsideResults && <div className="personal-picker-current">
        <span className="personal-label">Current selection</span>
        <div><span>{selectedName}</span><span className="personal-selected-check"><Check size={16} aria-hidden="true" /></span></div>
        {selected.isPending && <p role="status">Loading selection…</p>}
        {selected.isError && <p role="alert" className="personal-error">{selected.error.message}
          <button type="button" onClick={() => void selected.refetch()}>Retry selection</button></p>}
        {selectedItem && !isSelectableReference(selectedItem, { group, categoryType, exclude }) &&
          <p className="personal-error">This selection is unavailable. Choose an active {account ? 'account' : 'category'} matching this transaction.</p>}
      </div>}
      {options.isPending ? <p role="status" className="personal-picker-message">Loading options…</p>
        : options.isError ? <div role="alert" className="personal-picker-message personal-error">
          <p>{options.error.message}</p><button type="button" onClick={() => void options.refetch()}>Retry</button>
        </div> : <>
          <ul className="personal-picker-options">
            {!required && <li><button type="button" aria-pressed={!value} onClick={() => choose('')}>
              <span>{placeholder || 'No account'}</span>{!value && <span className="personal-selected-check"><Check size={16} aria-hidden="true" /></span>}
            </button></li>}
            {items.map((item) => <li key={item.id}><button type="button" aria-pressed={value === item.id} onClick={() => choose(item.id)}>
              <span className="personal-account-icon"><Icon size={20} aria-hidden="true" /></span>
              <span className="personal-option-name">{item.name}</span>
              {value === item.id && <span className="personal-selected-check"><Check size={16} aria-hidden="true" /></span>}
            </button></li>)}
          </ul>
          {items.length === 0 && <p role="status" className="personal-picker-message">No matching {account ? 'accounts' : 'categories'}.</p>}
          {options.data.totalPages > 1 && <div className="personal-picker-pagination">
            <button type="button" disabled={page === 0} onClick={() => setPage((old) => old - 1)}>Previous</button>
            <span>Page {page + 1} of {options.data.totalPages}</span>
            <button type="button" disabled={page + 1 >= options.data.totalPages} onClick={() => setPage((old) => old + 1)}>Next</button>
          </div>}
        </>}
    </PickerSurface>}
    </AnimatePresence>
  </div>
}

export default ReferencePicker
