import { useId, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import Button from '../../components/common/Button.jsx'
import { copyText } from './groupActivation.js'

export function CopyField({ label, value }) {
  const id = useId()
  const input = useRef(null)
  const [status, setStatus] = useState(null)
  async function copy() {
    const copied = await copyText(value)
    if (copied) {
      setStatus('copied')
    } else {
      input.current?.focus()
      input.current?.select()
      setStatus('manual')
    }
  }
  return <div>
    <label htmlFor={id} className="text-sm text-muted">{label}</label>
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <input id={id} ref={input} readOnly value={value} aria-describedby={`${id}-status`}
        className="min-h-11 w-full min-w-0 rounded-xl sm:w-auto sm:flex-1 border border-line bg-canvas px-3 font-mono text-sm font-semibold text-ink"
        onFocus={(event) => event.currentTarget.select()} />
      <Button variant="secondary" onClick={() => void copy()} aria-label={`Copy ${label.toLowerCase()}`}>
        {status === 'copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        {status === 'copied' ? 'Copied' : 'Copy'}
      </Button>
    </div>
    <p id={`${id}-status`} aria-live="polite" className="mt-1 min-h-5 text-xs text-muted">
      {status === 'copied' && `${label} copied.`}
      {status === 'manual' && 'Copying is blocked in this browser. The text is selected; copy it manually.'}
    </p>
  </div>
}

/** Shows only the public Groups identity. The opaque reference and personal data are never displayed. */
function GroupIdentityCard({ identity }) {
  return <div className="space-y-4">
    <div className="max-w-xl space-y-4">
      <CopyField label="Username" value={identity.username} />
      <CopyField label="User code" value={identity.userCode} />
    </div>
    <p className="text-sm leading-6 text-muted">
      Share your username or user code so people can invite you to a group. They are not passwords and do not give
      anyone access to your account, money accounts or balances. Your username and code cannot be changed in this release.
    </p>
  </div>
}

export default GroupIdentityCard
