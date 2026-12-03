import { Link } from 'react-router-dom'
import Badge from '../../components/common/Badge.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { transactionRowInfo } from './transactionTypes.js'

function TransactionRow({ item }) {
  const info = transactionRowInfo(item)
  const account = item.type === 'TRANSFER' && item.sourceAccountName && item.destinationAccountName
    ? `${item.sourceAccountName} → ${item.destinationAccountName}`
    : [item.accountName, item.personName].filter(Boolean).join(' · ')

  return <li>
    <Link to={`/transactions/${item.id}`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-4 hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand sm:px-6">
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-semibold">{item.description || info.label}</p>
        <p className="mt-1 break-words text-xs text-muted">{info.label} · <DateDisplay value={item.transactionDate} locale="en-IN" />{account && ` · ${account}`}</p>
      </div>
      <div className="max-w-[45%] shrink-0 text-right">
        <p className="break-all text-sm font-semibold"><DashboardAmount amount={item.amount} tone={item.status === 'REVERSED' ? 'neutral' : info.tone} /></p>
        <div className="mt-1"><Badge>{item.status === 'REVERSED' ? 'Reversed' : 'Posted'}</Badge></div>
      </div>
    </Link>
  </li>
}

export default TransactionRow
