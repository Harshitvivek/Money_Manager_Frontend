import { Link } from 'react-router-dom'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'

const personalModes = { OTHER_PAID_FOR_ME: 'Someone paid for me', I_PAID_FOR_OTHERS: 'I paid for someone' }

const settlementNouns = {
  'group-settlement-propose': 'payment record', 'group-compensation-propose': 'settlement correction',
  'group-settlement-respond': 'payment response', 'group-compensation-respond': 'settlement correction response',
}
const projectionNouns = {
  'group-projection-expense': 'personal expense import',
  'group-projection-settlement': 'personal payment reconciliation',
}
const actionLabels = { confirm: 'Confirm', reject: 'Reject', cancel: 'Withdraw' }

function title(item) {
  const noun = item.kind === 'repayment' ? 'repayment' : item.kind === 'debt-payment' ? 'debt settlement'
    : item.kind === 'group-expense-create' ? 'group expense'
    : item.kind === 'group-expense-correct' ? 'group expense correction'
    : item.kind === 'group-expense-reverse' ? 'group expense reversal'
    : settlementNouns[item.kind] ?? projectionNouns[item.kind]
      ?? (item.kind.startsWith('personal-') ? 'payment on behalf' : 'transaction')
  return item.definitive ? `${noun.charAt(0).toUpperCase()}${noun.slice(1)} rejected` : `Unresolved ${noun}`
}

const splitLabels = { EQUAL: 'split equally', EXACT: 'exact amounts', PERCENT: 'percentages' }

function summary(item) {
  if (item.kind === 'group-projection-expense') {
    return { text: `Personal projection of group expense #${item.expenseId} (group #${item.groupId}) · revision ${item.payload.expectedSourceRevision}` }
  }
  if (item.kind === 'group-projection-settlement') {
    return { text: `Personal reconciliation of confirmed receipt #${item.receiptId} (group #${item.groupId})` }
  }
  if (item.kind === 'group-settlement-propose') {
    const kind = item.positionKind === 'BUSINESS_CLAIM'
      ? (item.payload.direction === 'BUSINESS_TO_EMPLOYEE' ? 'reimbursement from the business' : 'repayment to the business')
      : 'repayment between members'
    return { text: `Proposed payment in group #${item.groupId} · ${kind} · ${item.payload.transactionDate} · `, amount: item.payload.amount }
  }
  if (item.kind === 'group-settlement-respond') {
    return { text: `${actionLabels[item.action]} payment proposal #${item.settlementId} (group #${item.groupId}) · revision ${item.payload.expectedRevision}` }
  }
  if (item.kind === 'group-compensation-propose') {
    return { text: `Correction of confirmed payment #${item.settlementId} (group #${item.groupId}) · ${item.payload.transactionDate} · `, amount: item.payload.amount }
  }
  if (item.kind === 'group-compensation-respond') {
    return { text: `${actionLabels[item.action]} correction #${item.compensationId} of payment #${item.settlementId} (group #${item.groupId})` }
  }
  if (item.kind === 'group-expense-create') {
    const kind = item.expenseKind === 'BUSINESS' ? 'work expense (business owes you)' : `shared expense · ${splitLabels[item.payload.split.method]}`
    return { text: `New group expense in group #${item.groupId} · ${kind} · ${item.payload.transactionDate} · `, amount: item.payload.amount }
  }
  if (item.kind === 'group-expense-correct') {
    const body = item.payload.replacement
    return { text: `Correction of group expense #${item.expenseId} (group #${item.groupId}) · revision ${item.payload.expectedRevision} · ${body.transactionDate} · new amount `, amount: body.amount }
  }
  if (item.kind === 'group-expense-reverse') {
    return { text: `Reversal of group expense #${item.expenseId} (group #${item.groupId}) · revision ${item.payload.expectedRevision}` }
  }
  if (item.kind === 'reverse') return { text: `Reverse transaction #${item.id}` }
  if (item.kind === 'personal-reverse') return { text: `Reverse payment on behalf #${item.id} · revision ${item.payload.expectedRevision}` }
  if (item.kind === 'repayment') return { text: `Repayment for loan #${item.payload.originalTransactionId} · ${item.payload.transactionDate} · `, amount: item.payload.amount }
  if (item.kind === 'debt-payment') return { text: `Debt settlement ${item.debtRef} · ${item.payload.transactionDate} · `, amount: item.payload.amount }
  if (item.kind === 'personal-create' || item.kind === 'personal-correct') {
    const body = item.kind === 'personal-create' ? item.payload : item.payload.replacement
    const prefix = item.kind === 'personal-create' ? 'New payment on behalf' : `Correction of payment on behalf #${item.id}`
    return { text: `${prefix} · ${personalModes[body.kind]} · ${body.transactionDate} · `, amount: body.attributableAmount ?? body.paidAmount }
  }
  return { text: `${item.kind === 'update' ? `Correction #${item.id} · ${item.payload.type}` : `New transaction · ${item.payload.type}`} · ${item.payload.transactionDate} · `, amount: item.payload.amount }
}

function PendingTransaction({ operation, onRetrySuccess }) {
  if (operation.storageError) return <Card role="alert" className="p-5 text-negative">{operation.storageError} No new financial operation can be submitted.</Card>
  if (!operation.pending) return operation.cacheError || operation.recoveryMessage
    ? <Card role="status" className="p-5">{operation.cacheError || operation.recoveryMessage}</Card> : null
  const item = operation.pending
  if (item.ambiguousIdentifiers) return <Card role="alert" className="space-y-3 border-negative p-5">
    <h2 className="font-semibold">Saved operation needs recovery</h2>
    <p className="text-sm">An older app saved an identifier that may have lost precision. Do not retry or create a replacement. Check the result; if recorded, contact support with the saved request key.</p>
    <p className="break-all text-sm">Request key: {item.key}</p>
    {operation.retryError && <p className="text-sm text-negative">{operation.retryError}</p>}
    {operation.recoveryMessage && <p className="text-sm">{operation.recoveryMessage}</p>}
    <Button variant="secondary" disabled={operation.busy} onClick={operation.resolve}>Check result and stop if not applied</Button>
  </Card>
  const line = summary(item)
  const personal = item.kind === 'personal-create' ? item.payload : item.kind === 'personal-correct' ? item.payload.replacement : null
  // A group reversal has no version body; it still shows the group link and the no-personal-account note.
  const groupVersion = item.kind.startsWith('group-expense-') ? (item.payload.replacement ?? (item.kind === 'group-expense-create' ? item.payload : {})) : null
  return <Card className="space-y-3 border-negative p-5">
    <h2 className="font-semibold">{title(item)}</h2>
    <p className="text-sm text-muted">{item.definitive ? 'The server rejected this operation. You can retry it or change the request; an unchanged retry keeps its original key.' : 'The result may be unknown. Retry this exact operation before starting another. Do not repeat it as a new transaction.'}</p>
    <p className="text-sm">{line.text}{line.amount && <DashboardAmount amount={line.amount} />}</p>
    {personal && <div className="space-y-1 break-words text-sm text-muted">
      {personal.payerPersonAccountId && <p>Paid by person account #{personal.payerPersonAccountId}</p>}
      {personal.moneyAccountId && <p>Paid from money account #{personal.moneyAccountId}</p>}
      {personal.ownExpenseAmount && <p>My share: <DashboardAmount amount={personal.ownExpenseAmount} /></p>}
      {personal.expenseCategoryId && <p>Category #{personal.expenseCategoryId}</p>}
      {personal.shares?.map((share) => <p key={share.personAccountId}>Person account #{share.personAccountId}: <DashboardAmount amount={share.amount} /></p>)}
      {personal.description && <p className="whitespace-pre-wrap">Description: {personal.description}</p>}
    </div>}
    {item.payload?.reason && <p className="whitespace-pre-wrap break-words text-sm text-muted">Reason: {item.payload.reason}</p>}
    {item.kind === 'debt-payment' && <p className="text-sm text-muted">Money account #{item.payload.moneyAccountId}</p>}
    {groupVersion && <div className="space-y-1 break-words text-sm text-muted">
      {groupVersion.description && <p className="whitespace-pre-wrap">Description: {groupVersion.description}</p>}
      {groupVersion.split && <p>{groupVersion.split.participants.length} participant{groupVersion.split.participants.length === 1 ? '' : 's'}</p>}
      {groupVersion.groupCategoryId && <p>Group category #{groupVersion.groupCategoryId}</p>}
      <p>{groupVersion.myPersonalPosting
        ? 'This operation includes your selected private posting.'
        : 'No personal account is changed by this operation.'}</p>
      <Link className="inline-block font-semibold text-brand" to={item.expenseId ? `/groups/${item.groupId}/expenses/${item.expenseId}` : `/groups/${item.groupId}`}>{item.expenseId ? 'Open expense' : 'Open group'}</Link>
    </div>}
    {settlementNouns[item.kind] && <div className="space-y-1 break-words text-sm text-muted">
      {item.payload.description && <p className="whitespace-pre-wrap">Description: {item.payload.description}</p>}
      <p>This only records a payment made outside the app. No money is sent and no personal account is changed.</p>
      <Link className="inline-block font-semibold text-brand" to={item.settlementId ? `/groups/${item.groupId}/settlements/${item.settlementId}` : `/groups/${item.groupId}/settlements`}>
        {item.settlementId ? 'Open payment' : 'Open settlements'}</Link>
    </div>}
    {projectionNouns[item.kind] && <div className="space-y-1 break-words text-sm text-muted">
      <p>This changes only your private ledger. The group expense or confirmed receipt remains unchanged.</p>
      <Link className="inline-block font-semibold text-brand" to="/groups/reconciliation">Open personal reconciliation</Link>
    </div>}
    {item.payload && !personal && !item.kind.startsWith('group-') && item.kind !== 'debt-payment' && item.kind !== 'personal-reverse' && <div className="space-y-1 break-words text-sm text-muted">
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
    {operation.recoveryMessage && <p role="status" className="text-sm">{operation.recoveryMessage}</p>}
    {operation.cacheError && <p role="alert" className="text-sm text-negative">{operation.cacheError}</p>}
    <Button disabled={operation.busy} onClick={() => { void operation.retry().then((result) => {
      if (result) onRetrySuccess?.(result, item)
    }) }}>{operation.busy ? 'Retrying…' : 'Retry original operation'}</Button>
    {!item.definitive && <div className="space-y-2">
      <p className="text-sm text-muted">If you no longer want to retry, check the result and prevent any delayed submission. A recorded result still requires an exact retry.</p>
      <Button variant="secondary" disabled={operation.busy} onClick={operation.resolve}>Check result and stop if not applied</Button>
    </div>}
  </Card>
}

export default PendingTransaction
