import type { ProficiencyGroup } from '../types'

/**
 * From Rules/Characters/Proficiencies. Everyone starts at 0: the species sets the starting values.
 * "stats": what a training or tutoring check in downtime can be on; the player picks one. Placeholder: which stats go
 * with which proficiency isn't decided yet. Magic proficiencies train on Blue magic, their colour's magic value.
 */
export const PROFICIENCY_GROUPS: ProficiencyGroup[] = [
  {
    name: 'Weapons',
    proficiencies: [
      { name: 'Swords', covers: 'Short swords, longswords, greatswords', stats: ['Strength', 'Dexterity'] },
      { name: 'Daggers', covers: 'Knives and daggers', stats: ['Dexterity'] },
      { name: 'Axes', covers: 'Hand axes, battle axes', stats: ['Strength'] },
      { name: 'Blunt weapons', covers: 'Maces, hammers, clubs, flails', stats: ['Strength', 'Constitution'] },
      { name: 'Polearms', covers: 'Spears, halberds, glaives', stats: ['Strength', 'Dexterity'] },
      { name: 'Unarmed', covers: 'Fists, kicks, grappling', stats: ['Strength', 'Dexterity', 'Constitution'] },
      { name: 'Bows', covers: 'Short bows, longbows, great bows', stats: ['Dexterity'] },
      { name: 'Crossbows', covers: 'All crossbows', stats: ['Dexterity', 'Intelligence'] },
      { name: 'Firearms', covers: 'Guns of any kind', stats: ['Dexterity', 'Intelligence'] },
      { name: 'Thrown weapons', covers: 'Throwing knives, javelins, throwing axes', stats: ['Dexterity', 'Strength'] },
      { name: 'Shields', covers: 'Blocking and bashing with a shield', stats: ['Strength', 'Constitution'] },
      { name: 'Wands and staves', covers: 'Using wands and staves', stats: ['Intelligence', 'Dexterity'] },
    ],
  },
  {
    // The kinds of blue magic. Green, yellow and black magic are magic values, like stats (data/magic).
    name: 'Magic',
    proficiencies: [
      { name: 'Fire magic', covers: 'Fire, heat and flame', stats: ['Blue magic'] },
      { name: 'Ice magic', covers: 'Cold, frost and ice', stats: ['Blue magic'] },
      { name: 'Lightning magic', covers: 'Lightning and shocks', stats: ['Blue magic'] },
      { name: 'Water magic', covers: 'Making and moving water', stats: ['Blue magic'] },
      { name: 'Wind magic', covers: 'Air and wind', stats: ['Blue magic'] },
      { name: 'Earth magic', covers: 'Stone, soil and the ground', stats: ['Blue magic'] },
      { name: 'Illusion magic', covers: "Sights and sounds that aren't really there", stats: ['Blue magic'] },
    ],
  },
  {
    name: 'Movement',
    proficiencies: [
      { name: 'Sprinting', covers: 'Running fast, chasing, getting away', stats: ['Dexterity', 'Constitution'] },
      { name: 'Jumping', covers: 'Long jumps and high jumps', stats: ['Strength', 'Dexterity'] },
      { name: 'Climbing', covers: 'Walls, cliffs, ropes, trees', stats: ['Strength', 'Dexterity'] },
      { name: 'Swimming', covers: 'Swimming and diving', stats: ['Strength', 'Constitution'] },
      { name: 'Riding', covers: 'Horses and other mounts', stats: ['Dexterity', 'Charisma'] },
    ],
  },
  {
    name: 'Stealth and trickery',
    proficiencies: [
      { name: 'Sneaking', covers: 'Moving unseen and unheard', stats: ['Dexterity'] },
      { name: 'Lockpicking', covers: 'Locks and simple mechanisms', stats: ['Dexterity', 'Intelligence'] },
      { name: 'Pickpocketing', covers: 'Taking things without being noticed', stats: ['Dexterity'] },
      { name: 'Disguise', covers: 'Looking like someone else', stats: ['Charisma', 'Intelligence'] },
      { name: 'Traps', covers: 'Finding, disarming and setting traps', stats: ['Intelligence', 'Dexterity'] },
    ],
  },
  {
    name: 'Social',
    proficiencies: [
      { name: 'Persuasion', covers: 'Convincing people honestly', stats: ['Charisma'] },
      { name: 'Deception', covers: 'Lying and bluffing', stats: ['Charisma', 'Intelligence'] },
      { name: 'Intimidation', covers: 'Getting your way through fear', stats: ['Charisma', 'Strength'] },
      { name: 'Performance', covers: 'Music, acting, storytelling', stats: ['Charisma', 'Dexterity'] },
    ],
  },
  {
    name: 'Knowledge and craft',
    proficiencies: [
      { name: 'Perception', covers: 'Spotting things, noticing danger', stats: ['Intelligence'] },
      { name: 'Medicine', covers: 'Treating wounds and illness', stats: ['Intelligence', 'Dexterity'] },
      { name: 'Survival', covers: 'Tracking, foraging, finding shelter', stats: ['Intelligence', 'Constitution'] },
      { name: 'Animal handling', covers: 'Calming and training animals', stats: ['Charisma'] },
      { name: 'Crafting', covers: 'Making and repairing gear', stats: ['Dexterity', 'Intelligence'] },
      { name: 'Smithing', covers: 'Working metal: weapons, armor, tools', stats: ['Strength', 'Intelligence'] },
      { name: 'Engineering', covers: 'Building and fixing machines, yellow magic ones too', stats: ['Intelligence'] },
      { name: 'Cooking', covers: 'Good food, also on the road', stats: ['Intelligence', 'Dexterity'] },
      { name: 'History', covers: 'The past, and the creatures and places of the world', stats: ['Intelligence'] },
    ],
  },
]

export const ALL_PROFICIENCIES = PROFICIENCY_GROUPS.flatMap((group) => group.proficiencies)

/** The magic proficiencies: the kinds of blue magic. */
export const MAGIC_PROFICIENCIES: string[] =
  PROFICIENCY_GROUPS.find((group) => group.name === 'Magic')?.proficiencies.map((p) => p.name) ?? []
