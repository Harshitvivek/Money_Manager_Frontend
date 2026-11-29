import { Link, useParams } from 'react-router-dom'
import PageHeader from '../../components/layout/PageHeader.jsx'
import RepaymentHistory from './RepaymentHistory.jsx'

function RepaymentHistoryPage() {
  const { id } = useParams()
  return <div className="space-y-6">
    <Link to="/repayments" className="inline-block text-sm font-semibold text-brand hover:text-brand-dark">← Back to repayments</Link>
    <PageHeader title={id ? `Repayments for loan #${id}` : 'Repayment history'} description={id ? 'Linked repayment records for this original loan.' : 'All recorded repayments, including partial repayments.'} />
    {id && <Link to={`/transactions/${id}`} className="inline-block text-sm font-semibold text-brand">View original transaction</Link>}
    <RepaymentHistory key={id || 'all'} originalId={id} />
  </div>
}

export default RepaymentHistoryPage
