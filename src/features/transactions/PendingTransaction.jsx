import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'

function PendingTransaction({ operation }) {
  if (operation.storageError) return <Card role="alert" className="p-5 text-negative">{operation.storageError} No new financial operation can be submitted.</Card>
  if (!operation.pending) return operation.cacheError ? <Card role="alert" className="p-5 text-negative">{operation.cacheError}</Card> : null
  const item = operation.pending
  return <Card className="space-y-3 border-negative p-5">
    <h2 className="font-semibold">{item.kind === 'repayment' ? (item.definitive ? 'Repayment rejected' : 'Unresolved repayment') : (item.definitive ? 'Transaction rejected' : 'Unresolved transaction')}</h2>
    <p className="text-sm text-muted">{item.definitive ? 'The server rejected this operation. You can retry it or change the request; an unchanged retry keeps its original key.' : 'The result may be unknown. Retry this exact operation before starting another. Do not repeat it as a new transaction.'}</p>
    <p className="text-sm">{item.kind === 'reverse' ? `Reverse transaction #${item.id}` : `${item.kind === 'repayment' ? `Repayment for loan #${item.payload.originalTransactionId}` : item.kind === 'update' ? `Correction #${item.id} · ${item.payload.type}` : `New transaction · ${item.payload.type}`} · ${item.payload.transactionDate} · `}{item.payload && <DashboardAmount amount={item.payload.amount} />}</p>
    {item.payload && <div className="space-y-1 break-words text-sm text-muted">
      {item.payload.sourceAccountId && <p>Source account #{item.payload.sourceAccountId}</p>}
      {item.payload.destinationAccountId && <p>Destination account #{item.payload.destinationAccountId}</p>}
      {item.payload.personAccountId && <p>Person account #{item.payload.personAccountId}</p>}
      {item.payload.categoryId && <p>Category #{item.payload.categoryId}</p>}
      {item.payload.accountId && <p>Money account #{item.payload.accountId}</p>}
      {item.payload.dueDate && <p>Due {item.payload.dueDate}</p>}
      {item.payload.description && <p className="whitespace-pre-wrap">Description: {item.payload.description}</p>}
      {item.payload.notes && <p className="whitespace-pre-wrap">Notes: {item.payload.notes}</p>}
    </div>}
    {operation.retryError && <p role="alert" className="text-sm text-negative">{operation.retryError}</p>}
    {operation.cacheError && <p role="alert" className="text-sm text-negative">{operation.cacheError}</p>}
    <Button disabled={operation.busy} onClick={operation.retry}>{operation.busy ? 'Retrying…' : 'Retry original operation'}</Button>
  </Card>
}

export default PendingTransaction
