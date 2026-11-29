import { useState } from 'react'
import Button from '../../components/common/Button.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import CategoryReport from './CategoryReport.jsx'
import LendingReport from './LendingReport.jsx'
import MonthlyReport from './MonthlyReport.jsx'
import StatementReport from './StatementReport.jsx'

const reports = [
  ['monthly', 'Monthly summary', MonthlyReport], ['category', 'Category summary', CategoryReport],
  ['statement', 'Account statement', StatementReport], ['lending', 'Lending and borrowing', LendingReport],
]

function ReportsPage() {
  const [selected, setSelected] = useState('monthly')
  const Report = reports.find(([key]) => key === selected)[2]
  return <div className="space-y-6"><PageHeader title="Reports" description="Explore financial activity using backend-generated reports." />
    <div className="flex flex-wrap gap-2" role="group" aria-label="Report type">{reports.map(([key, label]) => <Button key={key} variant={selected === key ? 'primary' : 'secondary'} aria-pressed={selected === key} onClick={() => setSelected(key)}>{label}</Button>)}</div>
    <Report />
  </div>
}

export default ReportsPage
