import { lazy, Suspense } from 'react'
import PageLoader from '../../components/common/PageLoader.jsx'

const CategoriesPage = lazy(() => import('./CategoriesPage.jsx'))

function CategoriesRoute() {
  return <Suspense fallback={<PageLoader />}><CategoriesPage /></Suspense>
}

export default CategoriesRoute
