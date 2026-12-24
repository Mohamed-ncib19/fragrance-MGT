import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import { settingsQuery, useUser } from '@/lib/session'
import { EmptyState, PageHeader, Panel } from '@/components/feedback'
import { rolesQuery } from './users'

/** Until the dashboard exists (Phase 4), this shows what remains to set up. */
export function HomePage() {
  const user = useUser()
  const settings = useQuery(settingsQuery)
  const roles = useQuery({ ...rolesQuery, enabled: user.can('users.manage') })
  const people = roles.data?.reduce((total, role) => total + role.userCount, 0) ?? 0

  const tasks = [
    user.can('settings.manage') && {
      title: 'Compléter les coordonnées', to: '/parametres',
      text: 'Téléphone et adresse, repris sur vos reçus.', done: !!settings.data?.phone && !!settings.data.address
    },
    user.can('settings.manage') && {
      title: 'Ajouter votre logo', to: '/parametres', text: "Affiché à la connexion et sur vos reçus.", done: !!settings.data?.logoId
    },
    user.can('users.manage') && {
      title: 'Créer un compte par employé', to: '/utilisateurs',
      text: "Chaque action est enregistrée au nom de son auteur.", done: people > 1
    }
  ].filter((task) => !!task)

  return (
    <>
      <PageHeader title={`Bonjour ${user.fullName.split(' ')[0]}`} />
      <Panel>
        {tasks.length === 0 ? (
          <EmptyState title="Votre compte est prêt" description="Les ventes, le stock et les clients apparaîtront ici dès qu'ils seront disponibles." />
        ) : (
          <ul className="divide-y">
            {tasks.map((task) => (
              <li key={task.title}>
                <Link
                  to={task.to}
                  className="flex items-center gap-4 px-5 py-4 outline-none first:rounded-t-xl last:rounded-b-xl hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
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
        )}
      </Panel>
    </>
  )
}
