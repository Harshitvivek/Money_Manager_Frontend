import LoadingSpinner from './LoadingSpinner.jsx'

function PageLoader({ label = 'Loading page' }) {
  return <div className="grid min-h-64 place-items-center"><LoadingSpinner label={label} /></div>
}

export default PageLoader
