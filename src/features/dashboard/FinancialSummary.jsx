import Card from '../../components/common/Card.jsx'
import DashboardAmount from './DashboardAmount.jsx'

const cards = [
  { field: 'totalAvailableMoney', label: 'Available money', tone: 'neutral' },
  { field: 'totalPayable', label: 'You owe', tone: 'negative' },
  { field: 'totalReceivable', label: 'Owed to you', tone: 'positive' },
  { field: 'netFinancialPosition', label: 'Net financial position', tone: 'auto' },
]

function FinancialSummary({ data }) {
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    {cards.map(({ field, label, tone }) => <Card key={field} className="min-w-0 p-5">
      <h2 className="text-sm font-medium text-muted">{label}</h2>
      <p className="mt-3 break-all text-2xl font-semibold tracking-tight"><DashboardAmount amount={data[field]} tone={tone} /></p>
    </Card>)}
  </div>
}

export default FinancialSummary
