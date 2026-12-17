# App
- [x] Add changelog.md to repository, versioning: major.minor.build (start with 0.1.10)
- [x] Downtime in the app: training, tutoring, studying, learning magic and treating wounds, with the time units they take. Each action on the page costs only one time unit.
	- [x] Downtime should be creatable/plannable on the GM side
	- [x] They can prepare downtime during a session, where they select explorable places and rewards (prepared), set how many time units the adventurers have and then start it.
	- [x] Progress made in exploration is saved (so adventurers could return to the same place later to explore)
- [x] Items as data, and studying items and weapons in downtime
	- [x] Items are data: an `items.json` in the game, and an Items kind in homebrew. Each has a name, a weight, and can have a study: the check to pass and what passing gives (a text, experience, spells to learn)
	- [x] Weapons can be studied too: it unlocks their hidden actions for the character who studied them. Players see "it looks like there is more to learn…" until then
	- [x] A campaign's things to study are these items and weapons, put in a downtime by the GM. Items to find in a place can be them, and can be studied once found
	- [x] Homebrew: for each kind, the GM picks whether a dataset's entries go on top of the game's or replace them, also when importing a file
- [x] Enemy personalities (EPs): a title and a description that guide the GM in playing one enemy, e.g. "COWARDLY: When surrounded by multiple enemies, he is tempted to run away. He will look to join brawls where his team is in the majority." The GM interprets them loosely: they're not hard rules, and in odd situations the GM decides, with the EP in mind. They make fights more varied and give room for roleplay.
	- [x] Personalities are data, like traits: a `personalities.json` in the game, and a Personalities kind in homebrew datasets
	- [x] Creatures are data too: a `creatures.json` (starting with the Goblin from the rules), and a Creatures kind in homebrew. Each creature lists the personalities it can draw at random
	- [x] A campaign's creatures are its data: the game's, with its homebrew on top. The campaign's own Enemies list goes away; enemies already made there move into the campaign's homebrew
	- [x] In an encounter, each enemy is: the creature, its personality, and changes to its stats for that one enemy
		- [x] Pick any personality for an enemy, or draw one at random from its creature's list (fully random: two can get the same)
		- [x] Several of one creature each get their own personality, and one button draws for all of them
	- [x] A rules note on enemy personalities, with about 12 first drafts; the Goblin's note lists the ones it can draw
	- [x] Players in a lobby don't get the GM's creatures and personalities
- [ ] Move to TypeScript 7 once vue-tsc supports it (vue-tsc 3.4.3 doesn't: it needs TypeScript's old compiler, which 7 dropped).

# Character Creation
* [x] Nothing in TODO
# For me
- [ ] Give example scenarios for stopping a killing blow: attacking or distracting the enemy, shielding, taking the hit instead, magic. See [[Health and Wounds#Incapacitated]].
- [ ] Work out bleeding and poisoning, and how much easier being tended to makes the Constitution check.
- [x] Work out [[Down Time]], including how severe wounds are treated there.
- [ ] Go over which stats each proficiency is trained with: the "Trained with" column in [[Proficiencies]] is a first draft, also used by the app. See [[Down Time#Training]].
- [ ] Go over how many time units each spell takes to learn: the "Learning time" column in [[Spells]] is a first draft (about 1.75 × the cost, at least 2), also used by the app.
- [ ] Decide how much experience a proficiency needs to go up: the app uses (level + 1) × 10 for now. See [[Proficiencies#Gaining experience]].
- [ ] Decide the rarity of [[Traits#Uncommon traits|Gifted Talent]] (now Uncommon), and whether it has a downside.
- [ ] Design costly spells that help close wounds.
- [ ] Playtest the new weapon cards and spells: unlock levels, damage and charge costs are a first guess.
- [ ] Playtest the backgrounds and extra points: the childhood list (11 places) and the young adult point spreads are a first guess.
- [x] Decide whether dropping your weapon, or picking it up again, costs a die. See [[Weapons#Fighting with your fists]].
- [ ] Go over the first-draft enemy personalities, and which ones each creature can draw. (This was "work out enemy AI descriptions": now enemy personalities, see the App list.)
- [ ] Write more creatures: only the Goblin has numbers so far.
- [ ] Go over the first-draft [[Items]] and what studying them gives (in `items.json`), and decide what weight does.
- [ ] Make weapons with hidden actions to study, like the blue fire sword in [[Down Time#GM information]]: none of the game's weapons has one yet.
