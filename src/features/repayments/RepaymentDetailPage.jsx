import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import Badge from '../../components/common/Badge.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { repaymentDetailOptions } from './repaymentQueries.js'

function RepaymentDetailPage() {
  const { id } = useParams()
  const query = useQuery(repaymentDetailOptions(id))
  return <div className="space-y-6">
    <Link to="/repayments/history" className="inline-block text-sm font-semibold text-brand hover:text-brand-dark">← Back to repayment history</Link>
    <DashboardResult query={query} label="repayment details">{(item) => <>
      <PageHeader title={`Repayment #${item.id}`} description={item.type === 'REPAYMENT_RECEIVED' ? 'Money received' : 'Money paid'} />
      <Card className="space-y-5 p-6">
        <Badge>{item.type === 'REPAYMENT_RECEIVED' ? 'Received' : 'Paid'}</Badge>
        <div className="grid gap-5 sm:grid-cols-2">
          <div><p className="text-xs text-muted">Amount</p><p className="mt-1 break-all font-semibold"><DashboardAmount amount={item.amount} tone="neutral" /></p></div>
          <div><p className="text-xs text-muted">Repayment date</p><p className="mt-1"><DateDisplay value={item.transactionDate} /></p></div>
          <div><p className="text-xs text-muted">Original loan</p><Link className="text-brand" to={`/transactions/${item.originalTransactionId}`}>Transaction #{item.originalTransactionId}</Link></div>
          <div><p className="text-xs text-muted">Repayment transaction</p><Link className="text-brand" to={`/transactions/${item.repaymentTransactionId}`}>Transaction #{item.repaymentTransactionId}</Link></div>
          <div><p className="text-xs text-muted">Money account</p><Link className="text-brand" to={`/accounts/${item.accountId}`}>Account #{item.accountId}</Link></div>
          <div><p className="text-xs text-muted">Person account</p><Link className="text-brand" to={`/accounts/${item.personAccountId}`}>Account #{item.personAccountId}</Link></div>
        </div>
        {item.description && <div><p className="text-xs text-muted">Description</p><p className="mt-1 whitespace-pre-wrap break-words">{item.description}</p></div>}
        <Link className="inline-block text-sm font-semibold text-brand" to={`/repayments/loan/${item.originalTransactionId}`}>View loan repayment history</Link>
      </Card>
    </>}</DashboardResult>
  </div>
}

export default RepaymentDetailPage
