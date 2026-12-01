import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import PageHeader from '../../components/layout/PageHeader.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import { capabilitiesOptions } from '../personal/personalQueries.js'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import {
  BusinessRoles, NotFound, OpenBalances, OutsidePaymentNotice, PendingCorrections, PendingInbox, SettlementHistory,
} from './GroupSettlements.jsx'
import { groupErrorMessage, groupQueries, parseGroupId } from './groupRules.js'
import { settlementsEnabled } from './groupSettlementRules.js'

function Settlements({ userId, groupId }) {
  const group = useQuery(groupQueries.detail(userId, groupId))
  const capabilities = useQuery(capabilitiesOptions())
  const operation = useTransactionOperation()
  const title = group.data?.type === 'BUSINESS_EXPENSES' ? 'Reimbursements' : 'Settle up'
  const header = <PageHeader eyebrow={group.data ? <Link to={`/groups/${groupId}`} className="hover:text-ink">{group.data.name}</Link> : 'Groups'}
    title={title} description="Record payments made outside the app and confirm the ones made to you." />
  if (group.isPending) return <div className="space-y-6">{header}<SkeletonLoader label="Loading group" className="h-32 w-full" /></div>
  if (group.isError && !group.data) return <div className="space-y-6">{header}<NotFound description={groupErrorMessage(group.error)} /></div>
  const data = group.data
  const business = data.type === 'BUSINESS_EXPENSES'
  const restricted = data.myMembership.status !== 'ACTIVE'
  const enabled = settlementsEnabled(capabilities.data)
  return <div className="space-y-6">
    {header}
    <PendingTransaction operation={operation} />
    <OutsidePaymentNotice business={business} />
    {business && <BusinessRoles group={data} />}
    {restricted && <p className="rounded-xl bg-canvas p-3 text-sm text-ink">You are no longer an active member. You can still record, confirm
      and review payments for your own balances; other members' activity is not shown.</p>}
    {data.status !== 'ACTIVE' && <p className="rounded-xl bg-canvas p-3 text-sm text-ink">This group is archived. Payments can still be recorded and confirmed.</p>}
    {!enabled && !capabilities.isPending && <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-muted">
      Recording and confirming payments is not available right now. Existing records stay visible.</p>}
    <PendingInbox userId={userId} group={data} />
    <PendingCorrections userId={userId} group={data} />
    <OpenBalances userId={userId} group={data} enabled={enabled} />
    <SettlementHistory userId={userId} group={data} restricted={restricted} />
  </div>
}

function GroupSettlementsPage() {
  const { groupId } = useParams()
  const userId = useAuthStore((state) => state.user?.id)
  const id = parseGroupId(groupId)
  if (id === null) return <div className="space-y-6"><PageHeader title="Settle up" /><NotFound /></div>
  return <Settlements key={id} userId={userId} groupId={id} />
}

export default GroupSettlementsPage
