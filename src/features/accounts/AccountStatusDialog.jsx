import { useMutation, useQueryClient } from '@tanstack/react-query'
import { changeAccountStatus } from '../../api/account.api.js'
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx'
import { accountKeys } from './accountKeys.js'

function AccountStatusDialog({ account, onClose }) {
  const client = useQueryClient()
  const archiving = account.status === 'ACTIVE'
  const mutation = useMutation({
    mutationFn: () => changeAccountStatus(account.id, archiving ? 'archive' : 'restore'),
    meta: { affectsDashboard: true },
    onSuccess: async () => { await client.invalidateQueries({ queryKey: accountKeys.all }); onClose() },
  })
  const close = () => { if (!mutation.isPending) onClose() }
  return (
    <ConfirmDialog open onClose={close} onConfirm={() => mutation.mutate()} pending={mutation.isPending}
      title={archiving ? 'Archive account?' : 'Restore account?'}
      confirmLabel={mutation.isPending ? 'Saving…' : archiving ? 'Archive' : 'Restore'} destructive={archiving}>
      <p>{archiving ? `Archive ${account.name}? It cannot be used for new operations, but remains in historical records.` : `Restore ${account.name} so it can be used again?`}</p>
      {mutation.isError && <p role="alert" className="mt-3 text-negative">{mutation.error.message}</p>}
    </ConfirmDialog>
  )
}

export default AccountStatusDialog
