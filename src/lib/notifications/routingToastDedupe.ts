/** Shared so local welcome toast and ActivityEventsListener don't double-fire. */
const toastedRoutingIds = new Set<string>()

export function markRoutingInstructionToasted(id: string) {
  if (!id) return
  toastedRoutingIds.add(id)
}

export function hasRoutingInstructionToasted(id: string): boolean {
  return Boolean(id) && toastedRoutingIds.has(id)
}
