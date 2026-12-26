/**
 * Counting rewards. A "stamp" is one eligible bottle bought. A reward uses
 * `required` stamps; with `distinct`, they must be different perfumes.
 */
export interface Stamp {
  id: number
  productId: number
  earnedAt: number
}

export interface CountRule {
  required: number
  distinct: boolean
}

const group = (stamps: readonly Stamp[]): Stamp[][] => {
  const groups = new Map<number, Stamp[]>()
  for (const stamp of [...stamps].sort((a, b) => a.earnedAt - b.earnedAt || a.id - b.id)) {
    const list = groups.get(stamp.productId)
    if (list) list.push(stamp)
    else groups.set(stamp.productId, [stamp])
  }
  // Most repeated perfumes first: this is what allows the most rewards.
  return [...groups.values()].sort((a, b) => b.length - a.length || a[0]!.earnedAt - b[0]!.earnedAt || a[0]!.id - b[0]!.id)
}

/** Stamps to use for one reward, or null when there are not enough. */
export function stampsForReward(stamps: readonly Stamp[], { required, distinct }: CountRule): Stamp[] | null {
  if (distinct) {
    const groups = group(stamps)
    return groups.length < required ? null : groups.slice(0, required).map((g) => g[0]!)
  }
  if (stamps.length < required) return null
  return [...stamps].sort((a, b) => a.earnedAt - b.earnedAt || a.id - b.id).slice(0, required)
}

/**
 * Rewards that can be claimed now, and progress towards the following one.
 * `repeats` are bottles of a perfume already counted: they wait for a later reward.
 */
export function countRewards(stamps: readonly Stamp[], rule: CountRule): { available: number; progress: number; repeats: number } {
  let left = [...stamps]
  let available = 0
  for (;;) {
    const used = stampsForReward(left, rule)
    if (!used) break
    available++
    const ids = new Set(used.map((s) => s.id))
    left = left.filter((s) => !ids.has(s.id))
  }
  const progress = rule.distinct ? new Set(left.map((s) => s.productId)).size : left.length
  return { available, progress, repeats: left.length - progress }
}
