import { campaignRuleset, checkedSettings, type Campaign, type CampaignSettings } from './campaigns'
import { fileNameFor, formatJson } from '@/logic/shared/files'
import { findHomebrew, homebrewFields, replacedKinds, toHomebrew, type Homebrew } from '@/logic/homebrew/homebrew'
import { rulesetDataset, rulesetFor, type Ruleset } from '@/logic/rulesets/rulesets'

// A campaign's three files:
// - Ruleset: for players, to make characters for the campaign at home. Only what decides how a character is made
//   (logic/rulesets/rulesets).
// - Homebrew: the campaign's settings and all of its homebrew, the GM's parts too (creatures, enemy personalities,
//   what studying something gives). No lore. To reuse the rules and homebrew in another campaign.
// - Campaign: the whole campaign, lore and characters included. To keep it, or move it to another computer.
// All three have the settings and the homebrew in the same place, so each can be loaded as rules into a campaign.

export type ExportKind = 'ruleset' | 'homebrew' | 'campaign'

export const EXPORTS: { kind: ExportKind; label: string; help: string }[] = [
  { kind: 'ruleset', label: 'Ruleset', help: 'For your players' },
  { kind: 'homebrew', label: 'Homebrew', help: 'With your secrets, without lore' },
  { kind: 'campaign', label: 'Campaign', help: 'Everything' },
]

/** The settings a file has: all a campaign's, but for which homebrew dataset it uses (that's in the file itself). */
type FileSettings = Omit<CampaignSettings, 'homebrew'>

function fileSettings(settings: CampaignSettings): FileSettings {
  const { homebrew: _homebrew, ...rest } = settings
  return rest
}

/** A ruleset's file: its numbers, and what of the homebrew counts for making a character. */
export function rulesetFile(ruleset: Ruleset): string {
  const { hash, name, startingLevels, traits, homebrew } = ruleset
  return `${formatJson({ growth: 'ruleset', hash, name, settings: { startingLevels, traits }, homebrew })}\n`
}

/** The file for a campaign, of each kind. */
export function campaignFile(campaign: Campaign, kind: ExportKind): string {
  const ruleset = campaignRuleset(campaign)
  if (kind === 'ruleset') return rulesetFile(ruleset)
  const dataset = findHomebrew(campaign.settings.homebrew)
  const file: Record<string, unknown> = {
    growth: kind,
    hash: ruleset.hash,
    name: campaign.name,
    description: campaign.description,
    settings: fileSettings(campaign.settings),
    homebrew: dataset ? homebrewFields(dataset) : null,
  }
  if (kind === 'campaign') {
    // The lobby code stays: it's this computer's.
    const { lobbyCode: _code, ...rest } = campaign
    file.campaign = rest
  }
  return `${formatJson(file)}\n`
}

/** "sea-raiders-ruleset.json" */
export const campaignFileName = (campaign: Campaign, kind: ExportKind) => `${fileNameFor(campaign.name)}-${kind}.json`

/** A ruleset, homebrew or campaign file, read. */
export interface ReadExport {
  kind: ExportKind
  name: string
  description: string
  settings: CampaignSettings
  /**
   * Its homebrew as a dataset: all of it from a homebrew or campaign file, and from a ruleset file what counts for
   * making a character. Null: the game's own data.
   */
  dataset: Homebrew | null
  ruleset: Ruleset
  /** The hash in the file isn't the one its rules give: it was changed by hand. */
  changed: boolean
  /** A campaign file's campaign: lore, characters, downtime and so on. */
  campaign: Partial<Campaign> | null
}

const KINDS: ExportKind[] = ['ruleset', 'homebrew', 'campaign']

/** Reads a ruleset, homebrew or campaign file. */
export function readExport(text: string): ReadExport | { error: string } {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    return { error: `That isn't a JSON file: ${(error as Error).message}` }
  }
  const file = (typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {}) as Record<string, unknown>
  const kind = KINDS.find((k) => k === file.growth)
  if (!kind) {
    return toHomebrew(value)
      ? { error: "That's a homebrew dataset, not a ruleset: pick it as the campaign's homebrew, or import it in Homebrew." }
      : { error: "That isn't a ruleset, homebrew or campaign file." }
  }
  const given = (typeof file.settings === 'object' && file.settings !== null ? file.settings : {}) as Partial<CampaignSettings>
  const name = typeof file.name === 'string' && file.name.trim() ? file.name.trim() : 'Ruleset'
  const raw = typeof file.homebrew === 'object' && file.homebrew !== null ? (file.homebrew as Record<string, unknown>) : null
  // A ruleset file, and an older homebrew or campaign file, says with the homebrew whether it's used instead of the game's.
  const settings = checkedSettings({ ...given, homebrew: null, replaces: given.replaces ?? replacedKinds(raw) })
  let dataset = raw ? toHomebrew({ name, ...raw }) : null
  const ruleset = rulesetFor(name, settings, dataset && { ...dataset, replaces: settings.replaces })
  // A ruleset's homebrew is only part of a dataset: it gets an id of its own, the same for the same ruleset.
  if (kind === 'ruleset') dataset = rulesetDataset(ruleset)
  const campaign =
    kind === 'campaign' && typeof file.campaign === 'object' && file.campaign !== null
      ? (file.campaign as Partial<Campaign>)
      : null
  if (kind === 'campaign' && !campaign) return { error: 'That campaign file has no campaign in it.' }
  return {
    kind,
    name,
    description: typeof file.description === 'string' ? file.description : '',
    settings,
    dataset,
    ruleset,
    changed: typeof file.hash === 'string' && file.hash !== ruleset.hash,
    campaign,
  }
}
