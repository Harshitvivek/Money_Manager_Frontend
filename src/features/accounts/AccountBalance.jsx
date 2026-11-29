import { isZeroCurrency } from '../../utils/currency.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'

function AccountBalance({ group, amount }) {
  if (group === 'CUSTOM') return <span className="text-sm text-muted">Tracking only</span>
  if (amount == null) return <span className="text-sm text-muted">Balance unavailable</span>
  const label = group === 'PERSON'
    ? isZeroCurrency(amount) ? 'Settled' : amount.startsWith('-') ? 'Payable' : 'Receivable'
    : 'Current balance'
  return <div><p className="text-xs text-muted">{label}</p><p className="mt-1 break-all font-semibold"><DashboardAmount amount={amount} /></p></div>
}

export default AccountBalance
