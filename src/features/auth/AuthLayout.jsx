import { Wallet } from 'lucide-react'
import Card from '../../components/common/Card.jsx'

const sampleLedger = [
  { month: 'Jan', amount: 18400 },
  { month: 'Feb', amount: 22800 },
  { month: 'Mar', amount: 19600 },
  { month: 'Apr', amount: 31200 },
  { month: 'May', amount: 24200 },
  { month: 'Jun', amount: 26400 },
]
const maximumSpending = Math.max(...sampleLedger.map((entry) => entry.amount))
const june = sampleLedger.at(-1)
const juneTotal = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
}).format(june.amount)

function AuthLayout({ title, description, children, split = false }) {
  if (split) {
    return (
      <main className="signin-page">
        <div className="signin-shell">
          <section className="signin-brand" aria-label="Money Manager">
            <div className="signin-brand-logo">
              <span className="signin-wallet"><Wallet size={23} aria-hidden="true" /></span>
              <span>Money Manager<span className="signin-brand-tagline">A little clarity, every day.</span></span>
            </div>
            <div className="signin-brand-story">
              <p className="signin-eyebrow">YOUR MONEY, IN PERSPECTIVE</p>
              <h2>Less guesswork.<br />More peace of mind.</h2>
              <p>A home for your accounts, everyday spending, and the things you&apos;re working towards.</p>
            </div>
            <div className="signin-ledger-scene" aria-hidden="true">
              <div className="signin-ledger-paper signin-ledger-paper-back" />
              <div className="signin-ledger-paper signin-ledger-paper-middle" />
              <div className="signin-ledger">
                <div className="signin-ledger-heading"><span>Sample ledger</span><span>JAN — JUN</span></div>
                <p className="signin-ledger-label">June spending</p>
                <p className="signin-ledger-total">{juneTotal}</p>
                <p className="signin-ledger-note">The everyday, at a glance.</p>
                <div className="signin-ledger-chart">
                  {sampleLedger.map(({ month, amount }, index) => (
                    <div className="signin-ledger-column" key={month}>
                      <div className="signin-ledger-track">
                        <span className={`signin-ledger-bar ${month === 'Jun' ? 'signin-ledger-bar-current' : ''}`}
                          data-month={month} data-amount={amount} style={{ height: `${amount / maximumSpending * 100}%`, animationDelay: `${index * 45}ms` }} />
                      </div>
                      <span>{month}</span>
                    </div>
                  ))}
                </div>
                <div className="signin-ledger-footer"><span>Small steps. A clearer picture.</span><span>01 / 06</span></div>
              </div>
            </div>
            <p className="signin-brand-footnote">Make room for what matters.</p>
          </section>
          <section className="signin-form-panel" aria-labelledby="signin-heading">
            <div className="signin-form-inner">
              <p className="signin-form-eyebrow">YOUR PERSONAL FINANCIAL WORKSPACE</p>
              <h1 id="signin-heading">{title}</h1>
              <p className="signin-description">{description}</p>
              {children}
            </div>
            <p className="signin-form-footnote">A clearer picture starts with a simple habit.</p>
          </section>
        </div>
      </main>
    )
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-5 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-brand text-white"><Wallet size={22} aria-hidden="true" /></span>
          <span className="text-lg font-bold tracking-tight">Money Manager</span>
        </div>
        <Card className="p-6 sm:p-8">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-muted">{description}</p>
          {children}
        </Card>
      </div>
    </main>
  )
}

export default AuthLayout
