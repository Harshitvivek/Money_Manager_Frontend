import { Wallet } from 'lucide-react'
import Card from '../../components/common/Card.jsx'

function AuthLayout({ title, description, children }) {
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
