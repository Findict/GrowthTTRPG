import type { DowntimeAct, DowntimeInfo } from '@/logic/downtime/downtime'
import { gmConnection, joined } from './joinState'
import { send } from './protocol'

// The downtime in a lobby, as a player: what the GM's app tells them, and what they do.

/** The downtime from the GM: the parts players need, checked, since it comes from another browser. */
export function readDowntimeInfo(value: unknown): DowntimeInfo | null {
  const info = value as Partial<DowntimeInfo> | null
  if (typeof info !== 'object' || info === null || typeof info.id !== 'string') return null
  const list = <T>(items: unknown) => (Array.isArray(items) ? (items as T[]) : [])
  return {
    id: info.id,
    name: String(info.name ?? ''),
    units: Number(info.units) || 0,
    characterId: typeof info.characterId === 'string' ? info.characterId : null,
    left: Number(info.left) || 0,
    places: list(info.places),
    studies: list(info.studies),
    party: list(info.party),
    tutoring: list(info.tutoring),
    care: list(info.care),
    log: list(info.log),
  }
}

/** Sends the GM something the player did in the downtime. False: not connected. */
export function sendDowntimeAct(act: DowntimeAct): boolean {
  const lobby = joined.value
  if (!lobby || lobby.status !== 'joined' || !gmConnection?.open) return false
  send(gmConnection, { type: 'downtime', act })
  return true
}
