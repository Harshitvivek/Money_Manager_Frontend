import { useRef } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { changeCategoryStatus } from '../../api/category.api.js'
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx'
import { categoryKeys } from './categoryQueries.js'

function CategoryStatusDialog({ category, onClose }) {
  const client = useQueryClient()
  const submitting = useRef(false)
  const deactivating = category.status === 'ACTIVE'
  const mutation = useMutation({
    mutationFn: () => changeCategoryStatus(category.id, deactivating ? 'deactivate' : 'activate'),
    meta: { affectsDashboard: true },
    onSuccess: async () => { await client.invalidateQueries({ queryKey: categoryKeys.all }); onClose() },
    onSettled: () => { submitting.current = false },
  })
  const close = () => { if (!submitting.current) onClose() }
  const confirm = () => {
    if (submitting.current) return
    submitting.current = true
    mutation.mutate()
  }
  return <ConfirmDialog open onClose={close} onConfirm={confirm} pending={mutation.isPending}
    title={deactivating ? 'Deactivate category?' : 'Activate category?'}
    confirmLabel={mutation.isPending ? 'Saving…' : deactivating ? 'Deactivate' : 'Activate'} destructive={deactivating}>
    <p>{deactivating ? `Deactivate ${category.name}? It will not be available for new transactions, but remains in transaction history.` : `Activate ${category.name} for new ${category.type.toLowerCase()} transactions?`}</p>
    {mutation.isError && <p role="alert" className="mt-3 text-negative">{mutation.error.message}</p>}
  </ConfirmDialog>
}

export default CategoryStatusDialog
