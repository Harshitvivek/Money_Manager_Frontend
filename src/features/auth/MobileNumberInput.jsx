import { useState } from 'react'
import Input from '../../components/common/Input.jsx'
import { mobilePrefix, toNationalDigits } from '../../schemas/auth.schema.js'

export default function MobileNumberInput({ onChange, ...props }) {
  const [digits, setDigits] = useState('')
  return <Input label="Mobile number" prefix={mobilePrefix} type="tel" inputMode="numeric"
    autoComplete="tel-national" pattern="[0-9]{10}" required value={digits}
    onChange={(event) => {
      const next = toNationalDigits(event.target.value)
      event.target.value = next
      setDigits(next)
      onChange(event)
    }}
    hint={`Enter 10 digits. Country code ${mobilePrefix} is added automatically.`} {...props} />
}
