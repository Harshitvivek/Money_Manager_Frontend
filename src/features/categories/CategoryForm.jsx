import { useRef } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createCategory, updateCategory } from '../../api/category.api.js'
import Button from '../../components/common/Button.jsx'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import Select from '../../components/common/Select.jsx'
import { categoryFormSchema } from './categoryForm.js'
import { categoryKeys } from './categoryQueries.js'

function CategoryForm({ category, type, onClose }) {
  const client = useQueryClient()
  const submitting = useRef(false)
  const { register, handleSubmit, setError, formState: { errors } } = useForm({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: { name: category?.name || '', type: category?.type || type || 'EXPENSE' },
  })
  const mutation = useMutation({
    mutationFn: (values) => category ? updateCategory(category.id, values) : createCategory(values),
    meta: { affectsDashboard: true },
    onSuccess: async () => { await client.invalidateQueries({ queryKey: categoryKeys.all }); onClose() },
    onError: (error) => {
      if (error.errors && typeof error.errors === 'object' && !Array.isArray(error.errors)) {
        Object.entries(error.errors).forEach(([field, message]) => {
          if (['name', 'type'].includes(field) && typeof message === 'string') setError(field, { type: 'server', message })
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
  return <Modal open onClose={close} title={category ? 'Edit category' : 'Create category'}>
    <form className="space-y-4" noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
      {mutation.isError && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{mutation.error.message}</p>}
      <Input label="Name" required maxLength={100} error={errors.name?.message} {...register('name')} />
      <Select label="Type" error={errors.type?.message} hint={category ? 'A category used in a transaction cannot change type.' : 'Categories can only be used for transactions of the same type.'} {...register('type')}>
        <option value="INCOME">Income</option><option value="EXPENSE">Expense</option>
      </Select>
      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={close}>Cancel</Button>
        <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Saving…' : category ? 'Save changes' : 'Create category'}</Button>
      </div>
    </form>
  </Modal>
}

export default CategoryForm
