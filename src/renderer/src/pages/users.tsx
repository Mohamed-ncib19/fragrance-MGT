import { useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { queryOptions, useMutation, useQuery } from '@tanstack/react-query'
import { MoreHorizontal, Plus, Search } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { formatDateTime } from '@shared/dates'
import type { PermissionKey } from '@shared/permissions'
import { createUserSchema, newPassword, updateUserSchema, type PermissionOverride } from '@shared/schemas'
import { nameKey } from '@shared/text'
import type { RoleSummary, UserSummary } from '@shared/types'
import { api, call, errorMessage, showFieldErrors } from '@/lib/api'
import { queryClient, settingsQuery, useUser } from '@/lib/session'
import { EditSheet } from '@/components/edit-sheet'
import { ConfirmDialog, EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge, SubmitButton } from '@/components/feedback'
import { Field, FormError, PasswordInput } from '@/components/form'
import { PermissionEditor } from '@/components/permission-editor'
import { SelectField } from '@/components/select-field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const usersQuery = queryOptions({ queryKey: ['users'], queryFn: () => call(api.users.list()) })
export const rolesQuery = queryOptions({ queryKey: ['roles'], queryFn: () => call(api.roles.list()) })

export const refreshTeam = (): void => {
  for (const key of ['users', 'roles', 'audit', 'session']) void queryClient.invalidateQueries({ queryKey: [key] })
}

type Open = { kind: 'create' } | { kind: 'edit' | 'reset' | 'toggle'; user: UserSummary } | null

function UserStatus({ user }: { user: UserSummary }) {
  if (!user.isActive) return <StatusBadge tone="neutral">Désactivé</StatusBadge>
  if (user.isLocked) return <StatusBadge tone="danger">Bloqué temporairement</StatusBadge>
  if (user.mustChangePassword) return <StatusBadge tone="warning">Mot de passe provisoire</StatusBadge>
  return <StatusBadge tone="success">Actif</StatusBadge>
}

export function UsersPage() {
  const me = useUser()
  const users = useQuery(usersQuery)
  const roles = useQuery(rolesQuery)
  const settings = useQuery(settingsQuery)
  const [open, setOpen] = useState<Open>(null)
  const [search, setSearch] = useState('')
  const close = (): void => setOpen(null)

  const toggle = useMutation({
    mutationFn: (user: UserSummary) => call(api.users.setActive({ id: user.id, isActive: !user.isActive })),
    onSuccess: (user) => {
      refreshTeam()
      toast.success(user.isActive ? `Compte de ${user.fullName} réactivé` : `Compte de ${user.fullName} désactivé`)
    },
    onError: (error) => toast.error(errorMessage(error))
  })

  const key = nameKey(search)
  const rows = users.data?.filter((u) => nameKey(`${u.fullName} ${u.username} ${u.roleName}`).includes(key))

  return (
    <>
      <PageHeader
        title="Utilisateurs"
        description="Chaque personne se connecte avec son propre compte : ses actions sont enregistrées à son nom."
        actions={<Button onClick={() => setOpen({ kind: 'create' })}><Plus />Ajouter un utilisateur</Button>}
      />
      <Panel>
        <div className="relative border-b p-3">
          <Search className="absolute top-1/2 left-6 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search" value={search} onChange={(event) => setSearch(event.target.value)} className="max-w-xs pl-9"
            aria-label="Rechercher un utilisateur" placeholder="Nom, identifiant ou rôle"
          />
        </div>
        {users.isPending && <ListSkeleton />}
        {users.isError && <ErrorState error={users.error} onRetry={() => void users.refetch()} />}
        {rows?.length === 0 && (
          <EmptyState title="Aucun résultat" description={`Aucun utilisateur ne correspond à « ${search} ».`} />
        )}
        {rows && rows.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Nom</TableHead>
                <TableHead>Rôle</TableHead>
                <TableHead>État</TableHead>
                <TableHead>Dernière connexion</TableHead>
                <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((user) => (
                <TableRow key={user.id} className={user.isActive ? undefined : 'text-muted-foreground'}>
                  <TableCell className="py-3 pl-5">
                    <p className="font-medium">{user.fullName}</p>
                    <p className="text-muted-foreground">{user.username}</p>
                  </TableCell>
                  <TableCell>
                    {user.isOwner ? 'Propriétaire' : user.roleName}
                    {user.overrides.length > 0 && (
                      <p className="text-muted-foreground">
                        {user.overrides.length} exception{user.overrides.length > 1 && 's'}
                      </p>
                    )}
                  </TableCell>
                  <TableCell><UserStatus user={user} /></TableCell>
                  <TableCell>
                    {user.lastLoginAt ? formatDateTime(new Date(user.lastLoginAt), settings.data?.dateFormat) : 'Jamais'}
                  </TableCell>
                  <TableCell>
                    {user.canEdit && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Actions pour ${user.fullName}`}><MoreHorizontal /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-60">
                          <DropdownMenuItem onSelect={() => setOpen({ kind: 'edit', user })}>Modifier</DropdownMenuItem>
                          {user.id !== me.id && (
                            <DropdownMenuItem onSelect={() => setOpen({ kind: 'reset', user })}>
                              Réinitialiser le mot de passe
                            </DropdownMenuItem>
                          )}
                          {user.id !== me.id && !user.isOwner && (
                            <DropdownMenuItem
                              variant={user.isActive ? 'destructive' : 'default'}
                              onSelect={() => (user.isActive ? setOpen({ kind: 'toggle', user }) : toggle.mutate(user))}
                            >
                              {user.isActive ? 'Désactiver le compte' : 'Réactiver le compte'}
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>

      {roles.data && open?.kind === 'create' && <UserSheet roles={roles.data} onClose={close} />}
      {roles.data && open?.kind === 'edit' && <UserSheet roles={roles.data} user={open.user} onClose={close} />}
      {open?.kind === 'reset' && <ResetPasswordDialog user={open.user} onClose={close} />}
      {open?.kind === 'toggle' && (
        <ConfirmDialog
          open onOpenChange={(next) => !next && close()} destructive
          title={`Désactiver le compte de ${open.user.fullName} ?`}
          description="La personne ne pourra plus se connecter. Son historique est conservé et le compte peut être réactivé."
          confirmLabel="Désactiver le compte" onConfirm={() => toggle.mutate(open.user)}
        />
      )}
    </>
  )
}

const createForm = createUserSchema.omit({ overrides: true })
const editForm = updateUserSchema.omit({ overrides: true, id: true }).extend({ password: z.string() })
type UserForm = z.input<typeof createForm>

function UserSheet({ user, roles, onClose }: { user?: UserSummary; roles: RoleSummary[]; onClose: () => void }) {
  const me = useUser()
  // Nobody edits their own rights, and the owner's never change.
  const rightsLocked = !!user && (user.isOwner || user.id === me.id)
  const form = useForm<UserForm>({
    resolver: zodResolver(user ? editForm : createForm),
    defaultValues: { fullName: user?.fullName ?? '', username: user?.username ?? '', roleId: user?.roleId ?? 0, password: '' }
  })
  const [overrides, setOverrides] = useState<PermissionOverride[]>(user?.overrides ?? [])
  const roleId = useWatch({ control: form.control, name: 'roleId' })
  const base = useMemo(() => new Set(roles.find((r) => r.id === roleId)?.permissions), [roles, roleId])
  const effective = useMemo(() => {
    const set = new Set<PermissionKey>(base)
    for (const { permission, effect } of overrides) {
      if (effect === 'allow') set.add(permission)
      else set.delete(permission)
    }
    return set
  }, [base, overrides])

  const change = (next: Set<PermissionKey>): void => {
    const added = [...next].filter((p) => !base.has(p)).map((permission) => ({ permission, effect: 'allow' as const }))
    const removed = [...base].filter((p) => !next.has(p)).map((permission) => ({ permission, effect: 'deny' as const }))
    setOverrides([...added, ...removed])
  }

  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: ({ password, ...values }: UserForm) =>
      call(user ? api.users.update({ ...values, id: user.id, overrides }) : api.users.create({ ...values, password, overrides })),
    onSuccess: (saved) => {
      refreshTeam()
      toast.success(user ? `Compte de ${saved.fullName} enregistré` : `Compte de ${saved.fullName} créé`)
      onClose()
    },
    onError: (failure) => setError(showFieldErrors(failure, form.setError, ['fullName', 'username', 'roleId', 'password']))
  })
  const { errors } = form.formState

  return (
    <EditSheet
      title={user ? user.fullName : 'Nouvel utilisateur'}
      description={user ? `Identifiant : ${user.username}` : 'Un nouveau mot de passe lui sera demandé à la première connexion.'}
      error={error} pending={save.isPending} submitLabel={user ? 'Enregistrer' : 'Créer le compte'} onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        save.mutate(values)
      })}
    >
      <Field label="Nom complet" error={errors.fullName?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('fullName')} />}
      </Field>
      <Field label="Nom d'utilisateur" error={errors.username?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('username')} />}
      </Field>
      {!user && (
        <Field label="Mot de passe provisoire" hint="Au moins 8 caractères." error={errors.password?.message}>
          {(props) => <PasswordInput {...props} autoComplete="new-password" {...form.register('password')} />}
        </Field>
      )}
      {rightsLocked ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          {user.isOwner ? 'Le propriétaire garde toujours tous les droits.' : 'Vous ne pouvez pas modifier vos propres droits.'}
        </p>
      ) : (
        <>
          <SelectField
            control={form.control} name="roleId" label="Rôle" numeric placeholder="Choisir un rôle"
            options={roles.map((role) => ({
              value: String(role.id), label: role.name, disabled: !me.isOwner && !role.permissions.every((p) => me.can(p))
            }))}
          />
          {roleId > 0 && (
            <div className="border-t pt-5">
              <h3 className="font-medium">Droits de cette personne</h3>
              <p className="mt-1 mb-5 text-sm text-muted-foreground">
                Le rôle donne les droits de départ. Cochez ou décochez pour faire une exception.
              </p>
              <PermissionEditor value={effective} base={base} onChange={change} />
            </div>
          )}
        </>
      )}
    </EditSheet>
  )
}

const resetForm = z.object({ password: newPassword })

function ResetPasswordDialog({ user, onClose }: { user: UserSummary; onClose: () => void }) {
  const form = useForm<z.input<typeof resetForm>>({ resolver: zodResolver(resetForm), defaultValues: { password: '' } })
  const reset = useMutation({
    mutationFn: ({ password }: z.input<typeof resetForm>) => call(api.users.resetPassword({ id: user.id, password })),
    onSuccess: () => {
      refreshTeam()
      toast.success(`Mot de passe de ${user.fullName} réinitialisé`)
      onClose()
    }
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Réinitialiser le mot de passe de {user.fullName}</DialogTitle>
          <DialogDescription>
            Communiquez-lui ce mot de passe provisoire. Un nouveau lui sera demandé à la prochaine connexion.
          </DialogDescription>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={form.handleSubmit((values) => reset.mutate(values))}>
          <Field label="Mot de passe provisoire" hint="Au moins 8 caractères." error={form.formState.errors.password?.message}>
            {(props) => <PasswordInput {...props} autoComplete="new-password" {...form.register('password')} />}
          </Field>
          <FormError message={reset.error && errorMessage(reset.error)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Annuler</Button>
            <SubmitButton pending={reset.isPending}>Réinitialiser</SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
