import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import ErrorState from '../../components/common/ErrorState.jsx'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import Pagination from '../../components/common/Pagination.jsx'
import Select from '../../components/common/Select.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import CategoryForm from './CategoryForm.jsx'
import CategoryStatusDialog from './CategoryStatusDialog.jsx'
import { categoryDetailOptions, categoryListOptions } from './categoryQueries.js'

const types = [['', 'Overview'], ['INCOME', 'Income categories'], ['EXPENSE', 'Expense categories']]
const initial = { type: '', status: '', search: '', page: 0, sortBy: 'name', sortDirection: 'asc' }

function EditCategory({ id, onClose }) {
  const category = useQuery({ ...categoryDetailOptions(id), refetchOnWindowFocus: false })
  if (!category.isFetching && !category.isError && category.data) return <CategoryForm category={category.data} onClose={onClose} />
  return <Modal open onClose={onClose} title="Edit category">
    {category.isFetching ? <SkeletonLoader label="Loading category details" className="h-16 w-full" /> :
      <ErrorState title="Unable to load category details" description={category.error?.message} onRetry={() => void category.refetch()} />}
  </Modal>
}

function CategoriesPage() {
  const [filters, setFilters] = useState(initial)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [statusCategory, setStatusCategory] = useState(null)
  const params = { ...filters, size: 12 }
  for (const key of ['type', 'status', 'search']) if (!params[key]) delete params[key]
  const categories = useQuery(categoryListOptions(params))
  const change = (values) => setFilters((current) => ({ ...current, ...values, page: 0 }))

  return <div className="space-y-6">
    <PageHeader title="Categories" description="Organize income and expenses. Inactive categories remain in your transaction history."
      actions={<Button onClick={() => setCreating(true)}><Plus size={18} /> Create category</Button>} />
    <div className="flex flex-wrap gap-2" role="group" aria-label="Category types">
      {types.map(([type, label]) => <Button key={type} variant={filters.type === type ? 'primary' : 'secondary'} aria-pressed={filters.type === type}
        onClick={() => change({ type })}>{label}</Button>)}
    </div>
    <Card className="p-5">
      <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(event) => { event.preventDefault(); change({ search: search.trim() }) }}>
        <Input label="Search by name" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} />
        <Select label="Status" value={filters.status} onChange={(event) => change({ status: event.target.value })}>
          <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option>
        </Select>
        <Select label="Sort by" value={`${filters.sortBy}:${filters.sortDirection}`} onChange={(event) => {
          const [sortBy, sortDirection] = event.target.value.split(':'); change({ sortBy, sortDirection })
        }}>
          <option value="name:asc">Name A–Z</option><option value="name:desc">Name Z–A</option>
          <option value="createdAt:desc">Newest first</option><option value="createdAt:asc">Oldest first</option>
        </Select>
        <div className="flex items-end"><Button type="submit" variant="secondary" className="w-full">Search</Button></div>
      </form>
    </Card>
    <DashboardResult query={categories} label="categories">{(data) => <div className="space-y-4">
      {data.page > 0 && data.page >= data.totalPages ? <Card className="space-y-3 p-6">
        <p className="text-sm text-muted">This page is no longer available.</p>
        <Button variant="secondary" onClick={() => setFilters((current) => ({ ...current, page: Math.max(0, data.totalPages - 1) }))}>Go to available categories</Button>
      </Card> : data.items.length === 0 ? <Card><EmptyState title="No categories found" description="Create a category or adjust your filters." /></Card> :
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.items.map((category) => <Card key={category.id} className="p-5">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0">
            <h2 className="break-words font-semibold">{category.name}</h2><p className="mt-1 text-sm text-muted">{category.type === 'INCOME' ? 'Income' : 'Expense'}</p>
          </div><Badge variant={category.status === 'ACTIVE' ? 'positive' : 'neutral'}>{category.status === 'ACTIVE' ? 'Active' : 'Inactive'}</Badge></div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="secondary" aria-label={`Edit ${category.name}`} onClick={() => setEditingId(category.id)}>Edit</Button>
            <Button variant="secondary" aria-label={`${category.status === 'ACTIVE' ? 'Deactivate' : 'Activate'} ${category.name}`}
              onClick={() => setStatusCategory(category)}>{category.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</Button>
          </div>
        </Card>)}</div>}
      {data.totalPages > 1 && data.page < data.totalPages && <Pagination page={data.page + 1} pageCount={data.totalPages} onPageChange={(page) => setFilters((current) => ({ ...current, page: page - 1 }))} />}
    </div>}</DashboardResult>
    <AnimatePresence>
    {creating && <CategoryForm key="create" type={filters.type || 'EXPENSE'} onClose={() => setCreating(false)} />}
    {editingId && <EditCategory key={editingId} id={editingId} onClose={() => setEditingId(null)} />}
    {statusCategory && <CategoryStatusDialog key="status" category={statusCategory} onClose={() => setStatusCategory(null)} />}
    </AnimatePresence>
  </div>
}

export default CategoriesPage
