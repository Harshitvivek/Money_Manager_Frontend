import { CircleAlert } from 'lucide-react'
import Button from './Button.jsx'
import EmptyState from './EmptyState.jsx'

function ErrorState({ title = 'Something went wrong', description, onRetry }) {
  return (
    <div role="alert">
      <EmptyState
        icon={CircleAlert}
        title={title}
        description={description}
        action={onRetry && <Button variant="secondary" onClick={onRetry}>Try again</Button>}
      />
    </div>
  )
}

export default ErrorState
