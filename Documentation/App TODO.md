# App
- [x] Add changelog.md to repository, versioning: major.minor.build (start with 0.1.10)
- [ ] Downtime in the app: training, tutoring, studying, learning magic and treating wounds, with the time units they take
- [x] Enemy personalities (EPs): a title and a description that guide the GM in playing one enemy, e.g. "COWARDLY: When surrounded by multiple enemies, he is tempted to run away. He will look to join brawls where his team is in the majority." The GM interprets them loosely: they're not hard rules, and in odd situations the GM decides, with the EP in mind. They make fights more varied and give room for roleplay.
	- [x] Personalities are data, like traits: a `personalities.json` in the game, and a Personalities kind in homebrew datasets
	- [x] Creatures are data too: a `creatures.json` (starting with the Goblin from the rules), and a Creatures kind in homebrew. Each creature lists the personalities it can draw at random
	- [x] A campaign's creatures are its data: the game's, with its homebrew on top. The campaign's own Enemies list goes away; enemies already made there move into the campaign's homebrew
	- [x] In an encounter, each enemy is: the creature, its personality, and changes to its stats for that one enemy
		- [x] Pick any personality for an enemy, or draw one at random from its creature's list (fully random: two can get the same)
		- [x] Several of one creature each get their own personality, and one button draws for all of them
	- [x] A rules note on enemy personalities, with about 12 first drafts; the Goblin's note lists the ones it can draw
	- [x] Players in a lobby don't get the GM's creatures and personalities

# Character Creation
* [x] Nothing in TODO
# For me
- [ ] Give example scenarios for stopping a killing blow: attacking or distracting the enemy, shielding, taking the hit instead, magic. See [[Health and Wounds#Incapacitated]].
- [ ] Work out bleeding and poisoning, and how much easier being tended to makes the Constitution check.
- [x] Work out [[Down Time]], including how severe wounds are treated there.
- [ ] Decide which stat each proficiency is linked to, for training in [[Down Time]].
- [ ] Decide how many time units each spell takes to learn. See [[Down Time#Learning magic]].
- [ ] Decide the rarity of [[Traits#Uncommon traits|Gifted Talent]] (now Uncommon), and whether it has a downside.
- [ ] Design costly spells that help close wounds.
- [ ] Playtest the new weapon cards and spells: unlock levels, damage and charge costs are a first guess.
- [ ] Playtest the backgrounds and extra points: the childhood list (11 places) and the young adult point spreads are a first guess.
- [x] Decide whether dropping your weapon, or picking it up again, costs a die. See [[Weapons#Fighting with your fists]].
- [ ] Go over the first-draft enemy personalities, and which ones each creature can draw. (This was "work out enemy AI descriptions": now enemy personalities, see the App list.)
- [ ] Write more creatures: only the Goblin has numbers so far.
