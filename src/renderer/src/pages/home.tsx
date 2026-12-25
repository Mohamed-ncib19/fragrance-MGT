import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Banknote, Boxes, Check, Contact, ReceiptText, ShoppingBag, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { PermissionKey } from '@shared/permissions'
import { formatQuantity } from '@shared/quantity'
import { backupsQuery, settingsQuery, useUser } from '@/lib/session'
import { productsQuery, rulesQuery, stockQuery } from '@/lib/shop'
import { EmptyState, PageHeader, Panel } from '@/components/feedback'
import { usePeriod } from '@/components/period'
import { StockBadge } from '@/components/shop'
import { Button } from '@/components/ui/button'
import { Dashboard } from './dashboard'
import { rolesQuery } from './users'

const SHORTCUTS: { to: string; label: string; text: string; icon: LucideIcon; permission: PermissionKey }[] = [
  { to: '/ventes', label: 'Ventes', text: 'Retrouver une vente et son reçu', icon: ReceiptText, permission: 'sales.view' },
  { to: '/caisse', label: 'Caisse', text: 'Ouvrir le matin, compter le soir', icon: Banknote, permission: 'cash.manage' },
  { to: '/stock', label: 'Stock', text: 'Quantités, entrées et préparations', icon: Boxes, permission: 'stock.view' },
  { to: '/clients', label: 'Clients', text: 'Achats et parfums offerts', icon: Contact, permission: 'customers.view' }
]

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

  const tasks = [
    user.can('settings.manage') && {
      title: 'Compléter les coordonnées', to: '/parametres',
      text: 'Téléphone et adresse, repris sur vos reçus.', done: !!settings.data?.phone && !!settings.data.address
    },
    user.can('products.manage') && {
      title: 'Ajouter vos parfums', to: '/parfums', text: 'Avec un prix pour chaque volume vendu.', done: !!products.data?.some((p) => p.prices.length > 0)
    },
    declaresCosts && {
      title: 'Indiquer ce que vos parfums vous coûtent', to: '/parfums', text: "À côté du prix de chaque volume. Sans coût, pas de bénéfice.",
      done: !!products.data?.some((p) => p.prices.length > 0) && products.data.every((p) => !p.isActive || p.prices.every((price) => price.costMillimes !== null))
    },
    user.can('stock.create') && {
      title: 'Enregistrer le stock de départ', to: '/stock', text: 'Un parfum sans stock ne peut pas être vendu.', done: !!stock.data?.some((i) => i.quantityMilli > 0)
    },
    user.can('loyalty.manage') && {
      title: 'Activer la fidélité', to: '/fidelite', text: 'Choisissez quel parfum peut être offert.', done: !!rules.data?.some((r) => r.isActive)
    },
    user.can('users.manage') && {
      title: 'Créer un compte par employé', to: '/utilisateurs', text: 'Chaque action est enregistrée au nom de son auteur.', done: people > 1
    },
    user.can('backups.manage') && {
      title: 'Garder une copie ailleurs', to: '/sauvegardes', text: "Sur une clé USB ou un autre disque, en cas de panne ou de vol de l'ordinateur.",
      done: !!backups.data?.lastOutsideAt
    }
  ].filter((task) => !!task)
  // Shown once everything is known, so that nothing flashes as "to do".
  const isKnown = ![settings, roles, products, stock, rules, backups].some((q) => q.isLoading)
  // Once the shop sells, its figures come first and only what is left to do is listed.
  const isRunning = seesDashboard && !!stock.data?.some((i) => i.kind === 'perfume' && i.quantityMilli > 0)
  const listed = isRunning ? tasks.filter((task) => !task.done) : tasks
  const steps = isKnown && tasks.some((task) => !task.done) && (
    <Panel>
      <h2 className="border-b px-5 py-4 text-lg font-semibold">{isRunning ? 'Encore à faire' : 'Pour bien démarrer'}</h2>
      <ul className="divide-y">
        {listed.map((task) => (
          <li key={task.title}>
            <Link
              to={task.to}
              className="flex items-center gap-4 px-5 py-4 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span className={task.done ? 'grid size-7 place-items-center rounded-full bg-gold text-sidebar' : 'size-7 rounded-full border-2 border-input'}>
                {task.done && <Check className="size-4" aria-label="Fait" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{task.title}</span>
                <span className="block text-sm text-muted-foreground">{task.text}</span>
              </span>
              <ArrowRight className="size-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
  const shortcuts = SHORTCUTS.filter((s) => user.can(s.permission))

  return (
    <>
      <PageHeader
        title={`Bonjour ${user.fullName.split(' ')[0]}`}
        actions={
          <>
            {seesDashboard && period.picker}
            {user.can('sales.create') && <Button asChild><Link to="/vente"><ShoppingBag />Nouvelle vente</Link></Button>}
          </>
        }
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
      {!isRunning && steps}
      {seesDashboard && <Dashboard period={period} />}
      {isRunning && steps}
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
          {alerts.length > 8 && <p className="border-t px-5 py-3 text-sm"><Link to="/stock" className="underline underline-offset-4">Voir les {alerts.length} articles</Link></p>}
        </Panel>
      )}
      {!seesDashboard && shortcuts.length === 0 && tasks.length === 0 && !user.can('sales.create') && (
        <Panel><EmptyState title="Votre compte est prêt" description="Un administrateur doit encore vous donner accès aux écrans de la boutique." /></Panel>
      )}
    </>
  )
}
