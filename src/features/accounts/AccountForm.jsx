import { useRef } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createAccount, updateAccount } from '../../api/account.api.js'
import Button from '../../components/common/Button.jsx'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import Select from '../../components/common/Select.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import { accountFormSchema, accountPayload } from './accountForm.js'
import { accountKeys } from './accountKeys.js'

function AccountForm({ account, group, onClose }) {
  const client = useQueryClient()
  const editing = Boolean(account)
  const submitting = useRef(false)
  const { register, control, handleSubmit, setError, setValue, formState: { errors } } = useForm({
    resolver: zodResolver(accountFormSchema),
    defaultValues: {
      name: account?.name || '', description: account?.description || '',
      accountGroup: account?.accountGroup || group || 'MONEY',
      accountType: account?.accountType || 'CASH',
      openingBalance: account?.openingBalance || '0',
    },
  })
  const selectedGroup = useWatch({ control, name: 'accountGroup' })
  const mutation = useMutation({
    mutationFn: (values) => editing ? updateAccount(account.id, accountPayload(values, true)) : createAccount(accountPayload(values, false)),
    meta: { affectsDashboard: true },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: accountKeys.all })
      onClose()
    },
    onError: (error) => {
      if (error.errors && typeof error.errors === 'object' && !Array.isArray(error.errors)) {
        Object.entries(error.errors).forEach(([field, message]) => {
          if (['name', 'description', 'accountGroup', 'accountType', 'openingBalance'].includes(field) && typeof message === 'string') setError(field, { type: 'server', message })
        })
      }
    },
    onSettled: () => { submitting.current = false },
  })
  const close = () => { if (!submitting.current) onClose() }
  const submit = (values) => {
    if (submitting.current) return
    submitting.current = true
    mutation.mutate(values)
  }

  return (
    <Modal open onClose={close} title={editing ? 'Edit account' : 'Create account'}>
      <form className="space-y-4" noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
        {mutation.isError && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{mutation.error.message}</p>}
        <Input label="Name" required maxLength={100} error={errors.name?.message} {...register('name')} />
        {!editing && <>
          <Select label="Account group" error={errors.accountGroup?.message} {...register('accountGroup', { onChange: (event) => {
            if (event.target.value === 'CUSTOM') setValue('openingBalance', '0', { shouldValidate: true })
          } })}>
            <option value="MONEY">Money</option><option value="PERSON">Person</option><option value="CUSTOM">Custom</option>
          </Select>
          {selectedGroup === 'MONEY' && <Select label="Account type" error={errors.accountType?.message} {...register('accountType')}>
            <option value="CASH">Cash</option><option value="BANK">Bank</option><option value="WALLET">Wallet</option><option value="OTHER">Other</option>
          </Select>}
          {selectedGroup !== 'CUSTOM' && <Input label="Opening balance" inputMode="decimal" required hint={selectedGroup === 'PERSON' ? 'Positive means receivable; negative means payable.' : 'Enter a non-negative amount.'} error={errors.openingBalance?.message} {...register('openingBalance')} />}
          {selectedGroup === 'CUSTOM' && <p className="text-sm text-muted">Tracking only. Custom accounts start at zero and cannot be used in financial transactions.</p>}
        </>}
        <Textarea label="Description (optional)" maxLength={500} error={errors.description?.message} {...register('description')} />
        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={close}>Cancel</Button>
          <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create account'}</Button>
        </div>
      </form>
    </Modal>
  )
}

export default AccountForm
