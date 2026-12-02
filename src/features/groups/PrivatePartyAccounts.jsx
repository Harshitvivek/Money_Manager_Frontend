import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { createAccount } from '../../api/account.api.js'
import Button from '../../components/common/Button.jsx'
import Input from '../../components/common/Input.jsx'
import { accountKeys } from '../accounts/accountKeys.js'
import { privateOptionPage } from './groupPrivateOptions.js'
import PagedOptionSelect from './PagedOptionSelect.jsx'

function PrivatePartyAccounts({ userId, parties, selections, onChange, person }) {
  const client = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState(null)
  const lock = useRef(false)

  async function createPerson() {
    if (lock.current) return
    const label = name.trim()
    if (!label) { setError('Enter a private label for this PERSON account.'); return }
    lock.current = true
    setCreating(true)
    setError(null)
    try {
      await createAccount({ name: label, accountGroup: 'PERSON', openingBalance: '0', description: 'Private identity mapping for a group reconciliation' })
      await client.invalidateQueries({ queryKey: accountKeys.all })
      await person.refetch()
      setName('')
      setExpanded(false)
    } catch (failure) {
      await person.refetch()
      setError(!failure.status || failure.status >= 500
        ? 'The result of creating this private account is unknown. Refresh your PERSON accounts before trying again.'
        : failure.message || 'The private PERSON account could not be created.')
    } finally {
      lock.current = false
      setCreating(false)
    }
  }

  if (!parties.length) return null
  return <>
    {parties.map((party) => <PagedOptionSelect key={party.key} label={`Your private PERSON account for ${party.label}`}
      value={selections[party.key] ?? ''} onChange={(value) => onChange(party.key, value)}
      query={(params) => privateOptionPage(userId, 'PERSON', params)} itemLabel={(account) => account.name}
      emptyLabel="Choose your account" filterItem={(account) => account.id === selections[party.key]
        || !parties.some((other) => other.key !== party.key && selections[other.key] === account.id)} />)}
    <div className="space-y-2 rounded-xl bg-canvas p-3">
      <p className="text-sm text-muted">Only you choose these private PERSON accounts. Names are never matched automatically; other members cannot see your choices.</p>
      <Button variant="secondary" onClick={() => { setExpanded(!expanded); setError(null) }}>
        {expanded ? 'Cancel new identity' : 'Create a private PERSON identity'}
      </Button>
      {expanded && <div className="space-y-2">
        <Input label="Private label" value={name} onChange={(event) => setName(event.target.value)} maxLength={100}
          hint="Choose your own label; it does not have to match the group member's name." />
        {error && <p role="alert" className="text-sm text-negative">{error}</p>}
        <Button disabled={creating} onClick={() => void createPerson()}>{creating ? 'Creating…' : 'Create PERSON account'}</Button>
      </div>}
    </div>
  </>
}

export default PrivatePartyAccounts
