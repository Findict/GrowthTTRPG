import type { ProficiencyGroup } from '../types'

/** From Rules/Characters/Proficiencies. Everyone starts at 0: the species sets the starting values. */
export const PROFICIENCY_GROUPS: ProficiencyGroup[] = [
  {
    name: 'Weapons',
    proficiencies: [
      { name: 'Swords', covers: 'Short swords, longswords, greatswords' },
      { name: 'Daggers', covers: 'Knives and daggers' },
      { name: 'Axes', covers: 'Hand axes, battle axes' },
      { name: 'Blunt weapons', covers: 'Maces, hammers, clubs, flails' },
      { name: 'Polearms', covers: 'Spears, halberds, glaives' },
      { name: 'Unarmed', covers: 'Fists, kicks, grappling' },
      { name: 'Bows', covers: 'Short bows, longbows, great bows' },
      { name: 'Crossbows', covers: 'All crossbows' },
      { name: 'Firearms', covers: 'Guns of any kind' },
      { name: 'Thrown weapons', covers: 'Throwing knives, javelins, throwing axes' },
      { name: 'Shields', covers: 'Blocking and bashing with a shield' },
      { name: 'Wands and staves', covers: 'Using wands and staves' },
    ],
  },
  {
    // The kinds of blue magic. Green, yellow and black magic are magic values, like stats (data/magic).
    name: 'Magic',
    proficiencies: [
      { name: 'Fire magic', covers: 'Fire, heat and flame' },
      { name: 'Ice magic', covers: 'Cold, frost and ice' },
      { name: 'Lightning magic', covers: 'Lightning and shocks' },
      { name: 'Water magic', covers: 'Making and moving water' },
      { name: 'Wind magic', covers: 'Air and wind' },
      { name: 'Earth magic', covers: 'Stone, soil and the ground' },
      { name: 'Illusion magic', covers: "Sights and sounds that aren't really there" },
    ],
  },
  {
    name: 'Movement',
    proficiencies: [
      { name: 'Sprinting', covers: 'Running fast, chasing, getting away' },
      { name: 'Jumping', covers: 'Long jumps and high jumps' },
      { name: 'Climbing', covers: 'Walls, cliffs, ropes, trees' },
      { name: 'Swimming', covers: 'Swimming and diving' },
      { name: 'Riding', covers: 'Horses and other mounts' },
    ],
  },
  {
    name: 'Stealth and trickery',
    proficiencies: [
      { name: 'Sneaking', covers: 'Moving unseen and unheard' },
      { name: 'Lockpicking', covers: 'Locks and simple mechanisms' },
      { name: 'Pickpocketing', covers: 'Taking things without being noticed' },
      { name: 'Disguise', covers: 'Looking like someone else' },
      { name: 'Traps', covers: 'Finding, disarming and setting traps' },
    ],
  },
  {
    name: 'Social',
    proficiencies: [
      { name: 'Persuasion', covers: 'Convincing people honestly' },
      { name: 'Deception', covers: 'Lying and bluffing' },
      { name: 'Intimidation', covers: 'Getting your way through fear' },
      { name: 'Performance', covers: 'Music, acting, storytelling' },
    ],
  },
  {
    name: 'Knowledge and craft',
    proficiencies: [
      { name: 'Perception', covers: 'Spotting things, noticing danger' },
      { name: 'Medicine', covers: 'Treating wounds and illness' },
      { name: 'Survival', covers: 'Tracking, foraging, finding shelter' },
      { name: 'Animal handling', covers: 'Calming and training animals' },
      { name: 'Crafting', covers: 'Making and repairing gear' },
      { name: 'Smithing', covers: 'Working metal: weapons, armor, tools' },
      { name: 'Engineering', covers: 'Building and fixing machines, yellow magic ones too' },
      { name: 'Cooking', covers: 'Good food, also on the road' },
      { name: 'History', covers: 'The past, and the creatures and places of the world' },
    ],
  },
]

export const ALL_PROFICIENCIES = PROFICIENCY_GROUPS.flatMap((group) => group.proficiencies)

/** The magic proficiencies: the kinds of blue magic. */
export const MAGIC_PROFICIENCIES: string[] =
  PROFICIENCY_GROUPS.find((group) => group.name === 'Magic')?.proficiencies.map((p) => p.name) ?? []
