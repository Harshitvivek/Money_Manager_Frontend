function ActionError({ message }) {
  return message ? <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{message}</p> : null
}

export default ActionError
