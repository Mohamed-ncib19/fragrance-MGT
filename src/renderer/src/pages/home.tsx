import { useQuery } from '@tanstack/react-query'
import { Banknote, Boxes, Check, Contact, ReceiptText, SprayCan, type LucideIcon } from 'lucide-react'
import { cn } from 'cn'
import { Link } from 'react-router-dom'
import type { PermissionKey } from '@shared/permissions'
import { formatQuantity } from '@shared/quantity'
import { stockScreen } from '@/lib/navigation'
import { backupsQuery, settingsQuery, useUser } from '@/lib/session'
import { productsQuery, rulesQuery, stockQuery } from '@/lib/shop'
import { EmptyState, PageHeader, Panel } from '@/components/feedback'
import { usePeriod } from '@/components/period'
import { StockBadge } from '@/components/shop'
import { Button } from '@/components/ui/button'
import { Dashboard } from './dashboard'
import { rolesQuery } from './users'

const SHORTCUTS: { to: string; label: string; text: string; icon: LucideIcon; permission: PermissionKey }[] = [
  { to: '/ventes', label: 'Ventes passées', text: 'Retrouver une vente et son reçu', icon: ReceiptText, permission: 'sales.view' },
  { to: '/caisse', label: 'Caisse', text: 'Ouvrir le matin, compter le soir', icon: Banknote, permission: 'cash.manage' },
  { to: '/parfums', label: 'Parfums et stock', text: 'Prix et quantités qui restent', icon: SprayCan, permission: 'products.view' },
  { to: '/stock', label: 'Fournitures', text: 'Ingrédients, flacons et emballages', icon: Boxes, permission: 'stock.view' },
  { to: '/clients', label: 'Clients', text: 'Achats et parfums offerts', icon: Contact, permission: 'customers.view' }
]

interface Task { title: string; text: string; to: string; action: string; done: boolean }

const TaskText = ({ task }: { task: Task }) => (
  <div className="min-w-56 flex-1">
    <p className="font-medium">{task.title}</p>
    <p className="text-sm text-muted-foreground">{task.text}</p>
  </div>
)

/** The way to the first sale. Only the next step has a button: no choice to make. */
function Essentials({ tasks, next }: { tasks: Task[]; next: Task }) {
  const done = tasks.filter((task) => task.done).length
  return (
    <Panel guide="next-step">
      <div className="flex items-baseline justify-between gap-4 px-5 pt-5">
        <h2 className="text-lg font-semibold">Préparez votre boutique</h2>
        <p className="text-sm text-muted-foreground">{done} sur {tasks.length}</p>
      </div>
      <div className="mx-5 mt-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className="h-full rounded-full bg-gold transition-[width]" style={{ width: `${(done / tasks.length) * 100}%` }} />
      </div>
      <ol className="grid gap-1 p-3 pt-4">
        {tasks.map((task, index) => (
          <li key={task.title} aria-current={task === next ? 'step' : undefined} className={cn('flex flex-wrap items-center gap-4 rounded-lg p-3', task === next && 'bg-accent')}>
            <span className={cn('grid size-8 shrink-0 place-items-center rounded-full border text-sm font-semibold', task.done && 'border-gold bg-gold text-sidebar', task === next && 'border-primary bg-primary text-primary-foreground')}>
              {task.done ? <Check className="size-4" aria-label="Fait" /> : index + 1}
            </span>
            {task.done ? <p className="flex-1 text-muted-foreground">{task.title}</p> : <TaskText task={task} />}
            {task === next && <Button asChild><Link to={task.to}>{task.action}</Link></Button>}
          </li>
        ))}
      </ol>
    </Panel>
  )
}

export function HomePage() {
  const user = useUser()
  const period = usePeriod()
  const seesDashboard = user.can('dashboard.view')
  const settings = useQuery(settingsQuery)
  const roles = useQuery({ ...rolesQuery, enabled: user.can('users.manage') })
  const products = useQuery({ ...productsQuery, enabled: user.can('products.view') })
  const stock = useQuery({ ...stockQuery, enabled: user.can('stock.view') })
  const declaresCosts = user.can('products.manage') && user.can('finance.view') && user.can('finance.manage')
  const rules = useQuery({ ...rulesQuery, enabled: user.can('customers.view') })
  const backups = useQuery({ ...backupsQuery, enabled: user.can('backups.manage') })
  const people = roles.data?.reduce((total, role) => total + role.userCount, 0) ?? 0
  const alerts = seesDashboard ? [] : (stock.data?.filter((item) => item.isActive && item.status !== 'ok') ?? [])

  const sellsSomething = !!products.data?.some((p) => p.prices.length > 0)
  // Without these, nothing can be sold properly: shown first, one at a time.
  const essentials: Task[] = [
    user.can('products.manage') && {
      title: 'Ajouter votre premier parfum', text: 'Son nom, le prix de chaque volume et la quantité que vous avez.',
      to: '/parfums?nouveau', action: 'Ajouter un parfum', done: sellsSomething
    },
    user.can('stock.create') && user.can('stock.view') && {
      title: 'Mettre du stock', text: 'Un parfum sans stock ne peut pas être vendu.',
      to: `/parfums?stock=${products.data?.find((p) => p.isActive)?.id ?? ''}`, action: 'Ajouter du stock', done: !!stock.data?.some((i) => i.kind === 'perfume' && i.quantityMilli > 0)
    },
    user.can('settings.manage') && {
      title: 'Compléter les coordonnées', text: 'Le téléphone et l\'adresse de la boutique, repris sur vos reçus.',
      to: '/parametres', action: 'Compléter', done: !!settings.data?.phone && !!settings.data.address
    }
  ].filter((task) => !!task)
  const later: Task[] = [
    user.can('backups.manage') && {
      title: 'Garder une copie ailleurs', text: "Sur une clé USB ou un autre disque, en cas de panne ou de vol de l'ordinateur.",
      to: '/sauvegardes', action: 'Choisir', done: !!backups.data?.lastOutsideAt
    },
    declaresCosts && {
      title: 'Indiquer ce que vos parfums vous coûtent', text: 'À côté du prix de chaque volume. Sans coût, pas de bénéfice.',
      to: '/parfums', action: 'Indiquer', done: sellsSomething && !!products.data?.every((p) => !p.isActive || p.prices.every((price) => price.costMillimes !== null))
    },
    user.can('loyalty.manage') && {
      title: 'Activer la fidélité', text: 'Choisissez quel parfum peut être offert.', to: '/fidelite', action: 'Choisir', done: !!rules.data?.some((r) => r.isActive)
    },
    user.can('users.manage') && {
      title: 'Créer un compte par employé', text: 'Chaque action est enregistrée au nom de son auteur.', to: '/utilisateurs', action: 'Créer', done: people > 1
    }
  ].filter((task) => !!task)
  // Shown once everything is known, so that nothing flashes as "to do".
  const isKnown = ![settings, roles, products, stock, rules, backups].some((q) => q.isLoading)
  const next = isKnown ? essentials.find((task) => !task.done) : undefined
  const remaining = isKnown && !next ? later.filter((task) => !task.done) : []
  // Rows of zeros say nothing to someone who has not started.
  const isEmpty = user.can('products.manage') && user.can('products.view') && !sellsSomething
  const shortcuts = SHORTCUTS.filter((s) => user.can(s.permission))

  return (
    <>
      <PageHeader
        title={`Bonjour ${user.fullName.split(' ')[0]}`}
        actions={seesDashboard && !isEmpty && period.picker}
      />
      {!seesDashboard && shortcuts.length > 0 && (
        <nav aria-label="Raccourcis" className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-4">
          {shortcuts.map(({ to, label, text, icon: Icon }) => (
            <Link key={to} to={to} className="rounded-xl border bg-card p-5 outline-none hover:border-gold/60 focus-visible:ring-2 focus-visible:ring-ring">
              <Icon className="size-6 text-gold" />
              <span className="mt-3 block font-semibold">{label}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{text}</span>
            </Link>
          ))}
        </nav>
      )}
      {next && <Essentials tasks={essentials} next={next} />}
      {seesDashboard && !isEmpty && <Dashboard period={period} />}
      {remaining.length > 0 && (
        <Panel guide="later">
          <h2 className="border-b px-5 py-4 text-lg font-semibold">Quand vous aurez le temps</h2>
          <ul className="divide-y">
            {remaining.map((task) => (
              <li key={task.title} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                <TaskText task={task} />
                <Button variant="outline" size="sm" asChild><Link to={task.to}>{task.action}<span className="sr-only"> : {task.title}</span></Link></Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {alerts.length > 0 && (
        <Panel>
          <h2 className="border-b px-5 py-4 text-lg font-semibold">À réapprovisionner</h2>
          <ul className="divide-y">
            {alerts.slice(0, 8).map((item) => (
              <li key={item.id} className="flex items-center gap-4 px-5 py-3">
                <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
                <span className="text-sm text-muted-foreground">{formatQuantity(item.quantityMilli, item.unit)}</span>
                <span className="w-28 text-right"><StockBadge status={item.status} /></span>
              </li>
            ))}
          </ul>
          {alerts.length > 8 && <p className="border-t px-5 py-3 text-sm"><Link to={stockScreen(user.can)} className="underline underline-offset-4">Voir les {alerts.length} articles</Link></p>}
        </Panel>
      )}
      {!seesDashboard && shortcuts.length === 0 && essentials.length + later.length === 0 && !user.can('sales.create') && (
        <Panel><EmptyState title="Votre compte est prêt" description="Un administrateur doit encore vous donner accès aux écrans de la boutique." /></Panel>
      )}
    </>
  )
}
