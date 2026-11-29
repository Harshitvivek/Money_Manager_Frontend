const errorFields = {
  MOBILE_NUMBER_INVALID: 'mobileNumber',
  MOBILE_ALREADY_REGISTERED: 'mobileNumber',
  PASSWORD_WEAK: 'password',
  PASSWORD_MISMATCH: 'confirmPassword',
}

export function showAuthError(error, setError, fields) {
  if (error.errorCode === 'INVALID_CREDENTIALS') {
    return 'The mobile number or password is incorrect.'
  }

  let mapped = false
  let unmapped = false
  if (error.errors && typeof error.errors === 'object' && !Array.isArray(error.errors)) {
    for (const [field, message] of Object.entries(error.errors)) {
      if (fields.includes(field) && typeof message === 'string' && message) {
        setError(field, { type: 'server', message })
        mapped = true
      } else {
        unmapped = true
      }
    }
  }
  const field = errorFields[error.errorCode]
  if (!mapped && field && fields.includes(field)) {
    setError(field, { type: 'server', message: error.message })
    mapped = true
  }
  return !mapped || unmapped ? error.message : null
}
