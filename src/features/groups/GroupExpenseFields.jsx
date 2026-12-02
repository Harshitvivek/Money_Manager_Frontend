import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { createGroupCategory } from '../../api/groupExpense.api.js'
import Button from '../../components/common/Button.jsx'
import Input from '../../components/common/Input.jsx'
import Select from '../../components/common/Select.jsx'
import { cx } from '../../components/common/styles.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import ActionError from './ActionError.jsx'
import { MAX_PARTICIPANTS, selectedParticipants, splitMethodLabels, splitProgress } from './groupExpenseForm.js'
import { memberLabel, netDirection } from './groupExpenseFormat.js'
import { permissions } from './groupRules.js'
import { useGroupAction } from './useGroupAction.js'
import { groupExpenseQueries } from './groupExpenseQueries.js'
import PagedOptionSelect from './PagedOptionSelect.jsx'
import { useDebounced } from './useDebounced.js'

// Form fields shared by the create and correction pages.
const amountOf = (value) => <DashboardAmount amount={value} tone="neutral" />

export function Row({ label, children }) {
  return <div className="flex flex-wrap justify-between gap-x-3 gap-y-1"><span className="min-w-0 text-muted">{label}</span>
    <span className="break-all text-right font-semibold">{children}</span></div>
}

export function CategoryField({ userId, group, value, selectedOption, error, onChange }) {
  const action = useGroupAction()
  const [name, setName] = useState('')
  const [createdCategory, setCreatedCategory] = useState(null)
  const canManage = permissions.manage(group.myMembership, group)
  const add = () => {
    if (!name.trim()) return
    void action.run(() => createGroupCategory(group.id, { expectedGroupRevision: group.revision, name: name.trim() }), {
      onSuccess: (result) => { setName(''); setCreatedCategory(result.category); onChange(String(result.category.id)) },
    })
  }
  return <div className="space-y-2">
    <PagedOptionSelect label="Group category (optional)" value={value} onChange={onChange}
      selectedOption={String(createdCategory?.id) === String(value) ? createdCategory : selectedOption}
      query={(params) => groupExpenseQueries.categories(userId, group.id, params)}
      itemLabel={(category) => category.name} emptyLabel="No category" error={error}
      hint="Categories belong to this group, not to anyone’s personal records." />
    {canManage && <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1"><Input label="New group category" maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></div>
      <Button variant="secondary" disabled={action.pending || !name.trim()} onClick={add}>{action.pending ? 'Adding…' : 'Add category'}</Button>
    </div>}
    <ActionError message={action.error} />
  </div>
}

export function ParticipantPicker({ form, values, members, me, userId, groupId, error, note = 'Members who left the group cannot be added.' }) {
  const { register, setValue, getValues } = form
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(0)
  const [known, setKnown] = useState(members)
  const [seen, setSeen] = useState(null)
  const needle = useDebounced(filter.trim().replace(/^@/, ''), 300)
  const query = useQuery(groupExpenseQueries.activeMembers(userId, groupId, { page, search: needle }))
  if (query.data && query.data !== seen) {
    setSeen(query.data)
    setKnown((current) => {
      const merged = new Map(current.map((member) => [String(member.id), member]))
      query.data.items.forEach((member) => merged.set(String(member.id), member))
      return [...merged.values()]
    })
  }
  useEffect(() => {
    const current = getValues('participants')
    const existing = new Set(current.map((item) => item.membershipId))
    const added = known.filter((member) => !existing.has(String(member.id)))
      .map((member) => ({ membershipId: String(member.id), selected: false, amount: '', percentage: '' }))
    if (added.length) setValue('participants', [...current, ...added])
  }, [known, getValues, setValue])
  const memberById = useMemo(() => new Map(known.map((member) => [String(member.id), member])), [known])
  const visible = new Set((query.data?.items ?? []).map((member) => String(member.id)))
  const rows = values.participants.map((item, index) => ({ item, index, member: memberById.get(item.membershipId) }))
    .filter(({ item, member }) => member && (item.selected || visible.has(item.membershipId)))
  const selectedCount = selectedParticipants(values).length
  const progress = splitProgress(values)
  const setSelected = (indices, selected) => {
    let count = selectedParticipants(getValues()).length
    for (const index of indices) {
      const current = getValues(`participants.${index}.selected`)
      if (current === selected) continue
      if (selected && count >= MAX_PARTICIPANTS) break
      count += selected ? 1 : -1
      setValue(`participants.${index}.selected`, selected, { shouldValidate: false })
    }
  }
  return <fieldset className="space-y-3">
    <legend className="text-sm font-medium text-ink">Who shares this expense?</legend>
    <p className="text-sm text-muted">You can leave yourself out if you paid only for others. {note}</p>
    <Select label="Split" {...register('method')}>
      {Object.entries(splitMethodLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </Select>
    <Input label="Find member" type="search" value={filter} maxLength={100}
      onChange={(event) => { setFilter(event.target.value); setPage(0) }} placeholder="Name or username" />
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span aria-live="polite">{selectedCount} selected{selectedCount >= MAX_PARTICIPANTS && ` (limit ${MAX_PARTICIPANTS})`}</span>
      <span className="flex gap-2">
        <Button variant="ghost" onClick={() => setSelected(rows.map((row) => row.index), true)}>Select shown</Button>
        <Button variant="ghost" onClick={() => setSelected(rows.map((row) => row.index), false)}>Clear shown</Button>
      </span>
    </div>
    <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto rounded-xl border border-line">
      {rows.length === 0 && <li className="px-3 py-4 text-sm text-muted">No members match.</li>}
      {rows.map(({ item, index, member }) => {
        const id = `participant-${item.membershipId}`
        return <li key={item.membershipId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
          <input id={id} type="checkbox" className="size-5 shrink-0 accent-brand" {...register(`participants.${index}.selected`)} />
          <label htmlFor={id} className="flex min-h-11 min-w-0 flex-1 items-center break-words text-sm">{String(member.id) === String(me.id) ? `You (${memberLabel(member)})` : memberLabel(member)}</label>
          {item.selected && values.method === 'EXACT' && <div className="w-full sm:w-40">
            <Input aria-label={`Amount for ${member.username}`} inputMode="decimal" placeholder="0.00" {...register(`participants.${index}.amount`)}
              error={form.formState.errors.participants?.[index]?.amount?.message} /></div>}
          {item.selected && values.method === 'PERCENT' && <div className="w-full sm:w-40">
            <Input aria-label={`Percentage for ${member.username}`} inputMode="decimal" placeholder="0" endAdornment={<span className="pr-3 text-sm text-muted">%</span>}
              {...register(`participants.${index}.percentage`)} error={form.formState.errors.participants?.[index]?.percentage?.message} /></div>}
        </li>
      })}
    </ul>
    {query.isFetching && <p role="status" className="text-sm text-muted">Loading members…</p>}
    {query.isError && <p role="alert" className="text-sm text-negative">Members could not be loaded.
      <button type="button" className="ml-1 underline" onClick={() => void query.refetch()}>Retry</button></p>}
    {query.data && <div className="flex flex-wrap items-center gap-2 text-sm">
      <Button variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous members</Button>
      <span aria-live="polite">Page {page + 1} of {Math.max(query.data.totalPages, 1)}</span>
      <Button variant="ghost" disabled={page + 1 >= query.data.totalPages} onClick={() => setPage(page + 1)}>Next members</Button>
    </div>}
    {values.method === 'EQUAL' && <p className="text-sm text-muted">Equal shares are calculated exactly by the server; any leftover paise go one each to the lowest member IDs.</p>}
    {values.method !== 'EQUAL' && !progress && <p className="text-sm text-muted">Enter valid amounts to see what remains unallocated.</p>}
    {progress && values.method === 'EXACT' && <p className={cx('text-sm', netDirection(progress.remaining).sign === 0 ? 'text-muted' : 'text-negative')}>
      Allocated {amountOf(progress.allocated)} of {amountOf(progress.target)}
      {netDirection(progress.remaining).sign > 0 && <> · {amountOf(progress.remaining)} left</>}
      {netDirection(progress.remaining).sign < 0 && <> · {amountOf(netDirection(progress.remaining).amount)} too much</>}</p>}
    {progress && values.method === 'PERCENT' && <p className={cx('text-sm', progress.remaining === '0.0000' ? 'text-muted' : 'text-negative')}>
      Allocated {progress.allocated}% of 100.0000%{progress.remaining !== '0.0000' && ` · ${progress.remaining.replace(/^-/, '')}% ${progress.remaining.startsWith('-') ? 'too much' : 'left'}`}</p>}
    {progress && values.method !== 'EQUAL' && selectedParticipants(values).some((item) =>
      !(values.method === 'EXACT' ? item.amount : item.percentage).trim()) &&
      <p className="text-xs text-muted">Blank shares are not yet allocated and must be entered before posting.</p>}
    {error && <p role="alert" className="text-sm text-negative">{error}</p>}
  </fieldset>
}
