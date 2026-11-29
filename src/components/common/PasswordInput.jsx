import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import Input from './Input.jsx'

function PasswordInput(props) {
  const [visible, setVisible] = useState(false)

  return (
    <Input
      {...props}
      type={visible ? 'text' : 'password'}
      endAdornment={
        <button
          type="button"
          aria-label={visible ? 'Hide password' : 'Show password'}
          onClick={() => setVisible((previous) => !previous)}
          className="grid size-10 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
          disabled={props.disabled}
        >
          {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      }
    />
  )
}

export default PasswordInput
