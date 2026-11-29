import Card from '../components/common/Card.jsx'
import EmptyState from '../components/common/EmptyState.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'

function PlaceholderPage({ title, icon }) {
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Your workspace" title={title} description={`Your ${title.toLowerCase()} space will be available in a future update.`} />
      <Card>
        <EmptyState
          icon={icon}
          title={`${title} is coming soon`}
          description="There is nothing to show here yet. This space is ready for future functionality."
        />
      </Card>
    </div>
  )
}

export default PlaceholderPage
