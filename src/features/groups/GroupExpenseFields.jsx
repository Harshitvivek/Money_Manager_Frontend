import { useMemo, useState } from 'react'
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

// Form fields shared by the create and correction pages.
const amountOf = (value) => <DashboardAmount amount={value} tone="neutral" />

export function Row({ label, children }) {
  return <div className="flex flex-wrap justify-between gap-x-3 gap-y-1"><span className="min-w-0 text-muted">{label}</span>
    <span className="break-all text-right font-semibold">{children}</span></div>
}

export function CategoryField({ group, categories, register, error, onCreated }) {
  const action = useGroupAction()
  const [name, setName] = useState('')
  const canManage = permissions.manage(group.myMembership, group)
  const add = () => {
    if (!name.trim()) return
    void action.run(() => createGroupCategory(group.id, { expectedGroupRevision: group.revision, name: name.trim() }), {
      onSuccess: (result) => { setName(''); onCreated(result.category.id) },
    })
  }
  return <div className="space-y-2">
    <Select label="Group category (optional)" {...register('groupCategoryId')} error={error}
      hint={categories.truncated ? 'Only the first 500 categories are listed.' : 'Categories belong to this group, not to anyone’s personal records.'}>
      <option value="">No category</option>
      {categories.items.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
    </Select>
    {canManage && <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1"><Input label="New group category" maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></div>
      <Button variant="secondary" disabled={action.pending || !name.trim()} onClick={add}>{action.pending ? 'Adding…' : 'Add category'}</Button>
    </div>}
    <ActionError message={action.error} />
  </div>
}

export function ParticipantPicker({ form, values, members, me, error, note = 'Members who left the group cannot be added.' }) {
  const { register, setValue, getValues } = form
  const [filter, setFilter] = useState('')
  const needle = filter.trim().toLowerCase().replace(/^@/, '')
  const memberById = useMemo(() => new Map(members.map((member) => [String(member.id), member])), [members])
  const rows = values.participants.map((item, index) => ({ item, index, member: memberById.get(item.membershipId) }))
    .filter(({ member }) => member && (!needle || member.username.includes(needle) || member.displayName?.toLowerCase().includes(needle)))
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
    {members.length > 8 && <Input label="Find member" type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Name or username" />}
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span aria-live="polite">{selectedCount} of {members.length} selected{selectedCount >= MAX_PARTICIPANTS && ` (limit ${MAX_PARTICIPANTS})`}</span>
      <span className="flex gap-2">
        <Button variant="ghost" onClick={() => setSelected(rows.map((row) => row.index), true)}>{needle ? 'Select shown' : 'Select all'}</Button>
        <Button variant="ghost" onClick={() => setSelected(rows.map((row) => row.index), false)}>{needle ? 'Clear shown' : 'Clear'}</Button>
      </span>
    </div>
    <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto rounded-xl border border-line">
      {rows.length === 0 && <li className="px-3 py-4 text-sm text-muted">No members match.</li>}
      {rows.map(({ item, index, member }) => {
        const id = `participant-${item.membershipId}`
        return <li key={item.membershipId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
          <input id={id} type="checkbox" className="size-5 shrink-0 accent-brand" {...register(`participants.${index}.selected`)} />
          <label htmlFor={id} className="min-w-0 flex-1 break-words text-sm">{String(member.id) === String(me.id) ? `You (${memberLabel(member)})` : memberLabel(member)}</label>
          {item.selected && values.method === 'EXACT' && <div className="w-full sm:w-40">
            <Input aria-label={`Amount for ${member.username}`} inputMode="decimal" placeholder="0.00" {...register(`participants.${index}.amount`)}
              error={form.formState.errors.participants?.[index]?.amount?.message} /></div>}
          {item.selected && values.method === 'PERCENT' && <div className="w-full sm:w-40">
            <Input aria-label={`Percentage for ${member.username}`} inputMode="decimal" placeholder="0" endAdornment={<span className="pr-3 text-sm text-muted">%</span>}
              {...register(`participants.${index}.percentage`)} error={form.formState.errors.participants?.[index]?.percentage?.message} /></div>}
        </li>
      })}
    </ul>
    {values.method === 'EQUAL' && <p className="text-sm text-muted">Equal shares are calculated exactly by the server; any leftover paise go one each to the lowest member IDs.</p>}
    {progress && values.method === 'EXACT' && <p className={cx('text-sm', netDirection(progress.remaining).sign === 0 ? 'text-muted' : 'text-negative')}>
      Allocated {amountOf(progress.allocated)} of {amountOf(progress.target)}
      {netDirection(progress.remaining).sign > 0 && <> · {amountOf(progress.remaining)} left</>}
      {netDirection(progress.remaining).sign < 0 && <> · {amountOf(netDirection(progress.remaining).amount)} too much</>}</p>}
    {progress && values.method === 'PERCENT' && <p className={cx('text-sm', progress.remaining === '0.0000' ? 'text-muted' : 'text-negative')}>
      Allocated {progress.allocated}% of 100.0000%{progress.remaining !== '0.0000' && ` · ${progress.remaining.replace(/^-/, '')}% ${progress.remaining.startsWith('-') ? 'too much' : 'left'}`}</p>}
    {error && <p role="alert" className="text-sm text-negative">{error}</p>}
  </fieldset>
}
