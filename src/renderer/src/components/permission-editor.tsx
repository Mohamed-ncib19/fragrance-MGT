import { PERMISSION_GROUPS, type PermissionKey } from '@shared/permissions'
import { useUser } from '@/lib/session'
import { StatusBadge } from '@/components/feedback'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

/**
 * Permission checkboxes by group. With `base` (the role's permissions), each
 * difference is flagged, so an individual exception is never invisible.
 */
export function PermissionEditor({
  value, onChange, base, disabled = false
}: {
  value: ReadonlySet<PermissionKey>
  onChange: (next: Set<PermissionKey>) => void
  base?: ReadonlySet<PermissionKey>
  disabled?: boolean
}) {
  const user = useUser()
  const toggle = (key: PermissionKey, checked: boolean): void => {
    const next = new Set(value)
    if (checked) next.add(key)
    else next.delete(key)
    onChange(next)
  }
  return (
    <div className="grid gap-5">
      {PERMISSION_GROUPS.map((group) => (
        <fieldset key={group.label} className="grid gap-2.5">
          <legend className="mb-2.5 text-sm font-semibold">{group.label}</legend>
          {group.permissions.map(({ key, label }) => {
            const checked = value.has(key)
            const isException = base && base.has(key) !== checked
            return (
              <div key={key} className="flex min-h-6 items-center justify-between gap-3">
                <Label className="items-start gap-3 leading-snug font-normal">
                  <Checkbox
                    checked={checked}
                    // Nobody can hand out a right they do not have.
                    disabled={disabled || !user.holds(key)}
                    onCheckedChange={(next) => toggle(key, next === true)}
                  />
                  {label}
                </Label>
                {isException && <StatusBadge tone={checked ? 'gold' : 'warning'}>{checked ? 'Ajouté' : 'Retiré'}</StatusBadge>}
              </div>
            )
          })}
        </fieldset>
      ))}
    </div>
  )
}
