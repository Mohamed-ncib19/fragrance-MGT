import { Fragment, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { cn } from 'cn'
import { PERMISSION_LABELS, type PermissionKey } from '@shared/permissions'
import type { AuditEntry } from '@shared/types'
import { api, call } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { AUDIT_DOMAINS, actionLabel } from '@/lib/labels'
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel } from '@/components/feedback'
import { Field } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export function AuditPage() {
  const [domain, setDomain] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [openId, setOpenId] = useState<number | null>(null)
  const { day, recent } = useFormat()
  const audit = useInfiniteQuery({
    queryKey: ['audit', domain, from, to],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) =>
      call(
        api.audit.list({
          ...(domain !== 'all' && { domain }), ...(from && { from }), ...(to && { to }),
          ...(pageParam && { beforeId: pageParam })
        })
      ),
    getNextPageParam: (page) => page.nextBeforeId
  })
  const entries = audit.data?.pages.flatMap((page) => page.entries)

  return (
    <>
      <PageHeader title="Journal d'activité" description="Les actions sensibles, avec leur auteur. Ce journal ne peut être ni modifié ni effacé." />
      <Panel>
        <div className="flex flex-wrap gap-4 border-b px-5 py-3">
          <Field label="Activité" className="w-56">
            {(props) => (
              <Select value={domain} onValueChange={setDomain}>
                <SelectTrigger {...props}><SelectValue /></SelectTrigger>
                <SelectContent position="popper">
                  {AUDIT_DOMAINS.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="Du">
            {(props) => <Input {...props} type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />}
          </Field>
          <Field label="Au">
            {(props) => <Input {...props} type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />}
          </Field>
        </div>
        {audit.isPending && <ListSkeleton rows={8} />}
        {audit.isError && <ErrorState error={audit.error} onRetry={() => void audit.refetch()} />}
        {entries?.length === 0 && (
          <EmptyState title="Aucune activité" description="Aucune action enregistrée pour ces critères. Élargissez la période." />
        )}
        {entries && entries.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-44 pl-5">Date</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Concerne</TableHead>
                <TableHead>Par</TableHead>
                <TableHead className="w-28"><span className="sr-only">Détail</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => {
                const hasDetail = entry.before !== null || entry.after !== null
                const isOpen = openId === entry.id
                return (
                  <Fragment key={entry.id}>
                    <TableRow>
                      <TableCell className="py-2.5 pl-5">{recent(entry.at)}</TableCell>
                      <TableCell className="font-medium">{actionLabel(entry.action)}</TableCell>
                      {/* A drawer is known by its day. */}
                      <TableCell>{/^\d{4}-\d{2}-\d{2}$/.test(entry.entityLabel ?? '') ? day(entry.entityLabel!) : entry.entityLabel}</TableCell>
                      <TableCell>{entry.actorName}</TableCell>
                      <TableCell className="text-right">
                        {hasDetail && (
                          <Button variant="ghost" size="sm" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : entry.id)}>
                            Détail
                            <ChevronDown className={cn('transition-transform', isOpen && 'rotate-180')} />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                    {isOpen && (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={5} className="bg-muted/40 px-5 py-4 whitespace-normal"><Changes entry={entry} /></TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                )
              })}
            </TableBody>
          </Table>
        )}
        {audit.hasNextPage && (
          <div className="border-t p-3 text-center">
            <Button variant="ghost" disabled={audit.isFetchingNextPage} onClick={() => void audit.fetchNextPage()}>
              Afficher les activités plus anciennes
            </Button>
          </div>
        )}
      </Panel>
    </>
  )
}

const FIELD_LABELS: Record<string, string> = {
  nom: 'Nom', identifiant: 'Identifiant', role: 'Rôle', actif: 'Actif', exceptions: 'Exceptions', permissions: 'Droits',
  tentatives: 'Tentatives', boutique: 'Boutique', name: 'Nom de la boutique', phone: 'Téléphone', address: 'Adresse',
  email: 'E-mail', taxId: 'Matricule fiscal', currency: 'Devise', language: 'Langue', logoId: 'Logo',
  dateFormat: 'Format des dates', receiptWidth: 'Format des reçus', receiptHeader: 'Haut du reçu',
  receiptFooter: 'Bas du reçu', autoBackup: 'Sauvegarde automatique', lowStockDefault: 'Alerte de stock bas',
  discountMaxPercent: 'Remise maximum (%)', discountScope: 'Remises possibles', refundMaxDays: 'Délai de remboursement (jours)',
  code: 'Code', marque: 'Marque', categorie: 'Catégorie', description: 'Description', image: 'Photo', fidelite: 'Compte pour la fidélité',
  seuil: 'Alerte de stock bas', prix: 'Prix', volume: 'Volume', retire_flacon: 'Retire un flacon vide', stock_retire: 'Stock retiré', articles: 'Articles', date: 'Date',
  obtenu: 'Parfum obtenu', utilise: 'Ingrédients utilisés', quantite: 'Quantité', raison: 'Raison', unite: 'Unité', notes: 'Notes', note: 'Note',
  total: 'Total', remise: 'Remise', offerts: 'Parfums offerts', montant: 'Montant rendu', achats: 'Flacons à acheter', parfums: 'Parfums qui comptent', volumes: 'Volumes qui comptent', offert_selection: 'Offert dans la même sélection', cumul: 'Compte aussi pour les autres règles',
  differents: 'Tous différents', volume_min: 'Volume minimum', remises_comptees: 'Compte les articles remisés', validite: 'Validité (jours)',
  offert: 'Parfum offert', offerts_perdus: 'Parfums offerts non remis', fonction: 'Fonction', whatsapp: 'Numéro WhatsApp', fichier: 'Fichier', dossier: 'Dossier', sauvegarde_du: 'Sauvegarde du', sauvegarde_de_securite: 'Copie des données remplacées'
}

const permissionLabel = (key: string): string => PERMISSION_LABELS[key as PermissionKey] ?? key

function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'Vide'
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non'
  if (Array.isArray(value)) {
    if (value.length === 0) return 'Aucun'
    return value
      .map((item: string | { permission: string; effect: string }) =>
        typeof item === 'string' ? permissionLabel(item) : `${item.effect === 'allow' ? 'Ajouté' : 'Retiré'} : ${permissionLabel(item.permission)}`
      )
      .join(', ')
  }
  return String(value)
}

/** Only the fields that differ, as "before" and "after". */
function Changes({ entry }: { entry: AuditEntry }) {
  const before = (entry.before ?? {}) as Record<string, unknown>
  const after = (entry.after ?? {}) as Record<string, unknown>
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => show(before[key]) !== show(after[key]))
  if (keys.length === 0) return <p className="text-muted-foreground">Aucune valeur n'a changé.</p>
  return (
    <dl className="grid gap-3">
      {keys.map((key) => (
        <div key={key} className="grid gap-x-4 sm:grid-cols-[11rem_1fr]">
          <dt className="font-medium">{FIELD_LABELS[key] ?? key}</dt>
          <dd>
            {entry.before !== null && key in before && <p className="text-muted-foreground line-through">{show(before[key])}</p>}
            {entry.after !== null && <p>{show(after[key])}</p>}
          </dd>
        </div>
      ))}
    </dl>
  )
}
