import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import DashboardAmount from './DashboardAmount.jsx'

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const item = payload[0].payload
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-sm shadow-panel">
      <p className="text-muted">{item.name}</p>
      <p className="font-semibold"><DashboardAmount amount={item.raw} tone="neutral" /></p>
    </div>
  )
}

function MonthlyChart({ data }) {
  return (
    <div className="mt-6 h-52" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 12 }}>
          <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'var(--color-muted)' }} />
          <YAxis hide />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--color-canvas)' }} />
          <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={80}>
            {data.map((item) => <Cell key={item.name} fill={item.color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export default MonthlyChart
