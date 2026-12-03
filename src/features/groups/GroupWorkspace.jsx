import { Component, createRef, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion, useIsPresent, useReducedMotion } from 'motion/react'
import { useLocation, useMatch, useNavigate, useOutlet, useParams } from 'react-router-dom'

class SheetContent extends Component {
  container = createRef()

  getSnapshotBeforeUpdate(previous) {
    // Keep only an inert visual copy during exit; the live financial form unmounts immediately.
    if (previous.present && !this.props.present) return this.container.current.cloneNode(true)
    if (!previous.present && this.props.present) this.container.current.replaceChildren()
    return null
  }

  componentDidUpdate(previous, previousState, snapshot) {
    if (!snapshot) return
    snapshot.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'))
    this.container.current.replaceChildren(...snapshot.childNodes)
  }

  render() {
    return <div ref={this.container}>{this.props.present ? this.props.children : null}</div>
  }
}

function ExpenseSheet({ children, groupId, triggerRef }) {
  const dialogRef = useRef(null)
  const isPresent = useIsPresent()
  const reducedMotion = useReducedMotion()
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 767px)').matches)
  const location = useLocation()
  const navigate = useNavigate()
  const tab = new URLSearchParams(location.search).get('tab')
  const returnTo = `/groups/${groupId}${['activity', 'balances', 'expenses', 'members', 'settings'].includes(tab) ? `?tab=${tab}` : ''}`

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)')
    const update = () => setMobile(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!isPresent) {
      if (dialog.open) dialog.close()
      if (triggerRef.current?.isConnected) triggerRef.current.focus({ preventScroll: true })
      return
    }
    const focused = dialog.contains(document.activeElement) ? document.activeElement : null
    if (dialog.open && dialog.matches(':modal') !== mobile) dialog.close()
    if (!dialog.open) {
      if (mobile) dialog.showModal()
      else dialog.show()
      focused?.focus({ preventScroll: true })
    }
  }, [isPresent, mobile, triggerRef])

  useEffect(() => {
    if (!isPresent || !mobile) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [isPresent, mobile])

  const duration = reducedMotion ? 0 : mobile ? 0.22 : 0.14
  const exitDuration = reducedMotion ? 0 : mobile ? 0.16 : 0.14
  const ease = [0.2, 0, 0, 1]
  return <dialog ref={dialogRef} aria-label="Add expense" aria-hidden={!isPresent || undefined}
    inert={!isPresent || undefined} data-exiting={!isPresent || undefined} className="group-expense-route"
    onCancel={(event) => { event.preventDefault(); navigate(returnTo) }}>
    {mobile && <motion.div aria-hidden="true" className="group-expense-backdrop"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: exitDuration, ease } }}
      transition={{ duration, ease }} />}
    <motion.div className="group-expense-sheet"
      initial={reducedMotion ? false : { opacity: mobile ? 1 : 0, y: mobile ? '100%' : 0 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: mobile ? 1 : 0, y: mobile && !reducedMotion ? '100%' : 0, transition: { duration: exitDuration, ease } }}
      transition={{ duration, ease }}>
      <SheetContent present={isPresent}>{children}</SheetContent>
    </motion.div>
  </dialog>
}

export default function GroupWorkspace({ children }) {
  const match = useMatch('/groups/:groupId/expenses/new')
  const { groupId } = useParams()
  const outlet = useOutlet()
  const savedScroll = useRef(null)
  const triggerRef = useRef(null)
  const wasCreating = useRef(Boolean(match))
  const previousRestoration = useRef(null)
  useEffect(() => () => {
    if (previousRestoration.current !== null) window.history.scrollRestoration = previousRestoration.current
  }, [])
  useLayoutEffect(() => {
    if (match && previousRestoration.current === null) {
      previousRestoration.current = window.history.scrollRestoration
      window.history.scrollRestoration = 'manual'
    }
    if (wasCreating.current && !match) {
      const position = savedScroll.current
      savedScroll.current = null
      const frame = requestAnimationFrame(() => {
        if (position !== null && window.location.pathname === `/groups/${groupId}`) window.scrollTo(0, position)
        if (previousRestoration.current !== null) {
          window.history.scrollRestoration = previousRestoration.current
          previousRestoration.current = null
        }
      })
      wasCreating.current = false
      return () => cancelAnimationFrame(frame)
    }
    wasCreating.current = Boolean(match)
    return undefined
  }, [match, groupId])
  return <MotionConfig reducedMotion="user">
    <div inert={Boolean(match) || undefined} aria-hidden={Boolean(match) || undefined}
      className={match ? 'md:hidden' : undefined}
      onClickCapture={(event) => {
        const link = event.target.closest('a[href]')
        if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
          && link?.getAttribute('href')?.split('?')[0] === `/groups/${groupId}/expenses/new`) {
          savedScroll.current = window.scrollY
          triggerRef.current = link
          if (previousRestoration.current === null) {
            previousRestoration.current = window.history.scrollRestoration
            window.history.scrollRestoration = 'manual'
          }
        }
      }}>{children}</div>
    <AnimatePresence initial={false}>
      {match && <ExpenseSheet key={match.params.groupId} groupId={match.params.groupId} triggerRef={triggerRef}>{outlet}</ExpenseSheet>}
    </AnimatePresence>
  </MotionConfig>
}
