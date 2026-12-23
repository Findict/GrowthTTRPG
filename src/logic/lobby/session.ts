// After a reload: this tab's lobby, kept for the tab only (sessionStorage): a reload opens or joins it again, so a reload mid-game
// doesn't drop everyone. A player's lobby is kept once they're in. Leaving or closing the lobby forgets it.

export type Session =
  | { role: 'gm'; campaignId: string }
  | { role: 'player'; code: string; player: string; characterId: string | null }

const SESSION_KEY = 'growth.lobby-session'

export function remember(session: Session) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function forget(role: Session['role']) {
  if (readSession()?.role === role) sessionStorage.removeItem(SESSION_KEY)
}

export function readSession(): Session | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as Session | null
    return session?.role === 'gm' || session?.role === 'player' ? session : null
  } catch {
    return null
  }
}
