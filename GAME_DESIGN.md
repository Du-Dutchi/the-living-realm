# Game Design — The Living Realm

Citizens have four needs: hunger, thirst, rest and stress. Danger, cold and living conditions affect stress, and resting helps citizens recover. Health and happiness reflect how citizens are doing.

## Scars and Raid Parties

A Scar opens in the wilds and spreads thin vines that thicken over time. Its Red Ones approach settlements and citizens, kill animals in a single strike, and leave remains. Citizens rally in pairs for local defence. A settlement can raise a Raid Party containing one quarter of its population, rounded down. Players can drag-select parties on the isometric map, then right-click to move or attack. Defeating a Scar stops new growth, and citizens return to routine work when the party disbands.

## Pitch

A single-player, 16-bit medieval civilisation simulator where you **govern rather than command**. You start with a small founding settlement on a procedurally generated land. Through policies — not clicks on peasants — you guide its growth into a prosperous network of towns, balancing food, materials, health, happiness, commerce, security and the hazards of the world.

## Pillars

1. **Govern, don't command.** The player's verbs are policies, priorities and approvals. Citizens and planners do the rest.
2. **A living world.** Citizens have needs and routines; goods are physically carried; seasons matter. Watching should be a pleasure.
3. **Geography is destiny.** Rivers, forests, hills and coast shape what each settlement becomes.
4. **Earned expansion.** New settlements are founded only when the realm is prosperous and stable enough to support them.
5. **Economy before war.** Warfare exists only as a security concern (bandits, raids, defence), never the main loop.
6. **Every world is different.** Seeded generation; share a seed to share a world.

## Player role and verbs

The player is the realm's governing council. Planned verbs:

- **Policies** — six strategic sliders today (food production, resource gathering, housing & construction, commerce, defence, infrastructure), more in later ages; later also rationing, taxation, expansion stance.
- **Building** — order buildings from the build catalog and place them on the map; reorder the build queue, cancel unfinished work, pull down finished buildings.
- **Charters & approvals** — approve proposals raised by the simulation (e.g. "Found a new settlement at Riverbend?", "Commission a granary?").
- **Edicts** — temporary measures in response to events (quarantine, festival, emergency rations).
- **Observation tools** — overlays, ledgers, citizen biographies, settlement reports.

Explicitly **not** player verbs: selecting citizens, moving units, assigning jobs to individuals.

## Core loop

Observe → read reports and overlays → adjust policies → watch citizens and planners respond → face consequences (shortages, unrest, events) → adjust again. Over hours: the settlement grows tiers, specialises by geography, and spawns daughter settlements connected by roads and trade.

## Simulation pillars

- **Citizens:** hunger, thirst, rest and stress, plus skills, age and household. Utility AI picks the best available task at each decision. Survival needs take priority over policy weights.
- **Tasks:** settlements post work; citizens claim it. Policies scale task priorities.
- **Resources:** physical nodes (trees, stone, ore, fish, game, fertile soil). Harvesting depletes; some regrow.
- **Buildings:** the player orders them from the build catalog and places them; the council advises what is needed. Construction needs delivered materials and labour.
- **Logistics:** stockpiles and haulers; roads emerge from foot traffic and planning.
- **Population:** births, ageing, death, migration driven by prosperity, housing and happiness.
- **Health & happiness:** diet variety, housing quality, sanitation, safety, leisure.
- **Economy:** production chains, consumption, inter-settlement trade, taxation.
- **Technology:** knowledge accrues from activity and institutions.
- **Events:** harvests, weather, fire, disease, bandits, merchants.
- **Exploration:** fog of war, scouting, discovery, expansion proposals.

## Time

The game runs in real time with pause and 1x, 2x, 5x and 10x speeds. One in-game day lasts 40 seconds at 1x. A 40-day year takes about 27 minutes at 1x and 160 seconds at 10x.

## Presentation

16-bit pixel art, top-down and zoomed-out, warm medieval palette, wood-and-parchment UI. Readability at a glance over detail. The realm should feel warm, charming, peaceful and alive.

**Art direction (Phase 13).**
- **One consistent style.** 16 px tiles, 12 × 16 px people and buildings to the same scale, one top-down view and light from the upper left everywhere. Nearest-neighbour filtering keeps every pixel crisp.
- **Palette.** Natural greens and earthy browns, warm timber, muted stone, blue rivers and lakes.
- **Seasons repaint the map.** Fresh greens and blossom in spring, gold and russet woods in autumn with falling leaves, snow on fields, hills and boughs in winter, and darker water.
- **The land moves.** Rivers flow, water glints, trees and grass sway.
- **People are readable at a glance.** Tunics show the trade (green farmers, brown woodcutters, grey stone gatherers, orange builders, blue scholars, red merchants) and families share skin and hair tones. Everyone animates what they do: walking, carrying a sack, chopping, mining, hoeing, gathering, hammering, eating, reading, warming their hands, chatting, playing, and resting or lying sick.
- **Buildings tell their story.**
  - A site is staked and stocked, the timber frame goes up, and the walls and roof rise over it as the work is done.
  - Finished buildings keep the style of the age they were built in: thatch and wattle, then clay tiles and plaster, then slate and stone. A town's history shows in its streets.
  - Fields go from ploughed earth to sprouts, green rows, gold, stubble with stooks, then snow.
- **Day and night.** Dawn and dusk glow amber and nights are blue. At night windows light up and the hall's campfire glows; summer days are longer than winter ones. Chimneys and forges smoke, more in the cold.
- **Weather is decorative but honest.** Rain or snow follows the season and the hazards: no rain in a drought, more in a wet year or a flood. The simulation's own weather stays the yearly almanac and its hazards.
- **Never revealing.** Lights, smoke, fires and sounds come only from tiles in sight.
- **Reduced visual effects** turns off particles and tile animation for slower machines and calmer eyes.

**Sound (Phase 13).**
- **Music.** Original, gentle chiptune in four pieces:
  - *Meadow Morning* (spring days, D Dorian);
  - *Harvest Road* (summer and autumn, F major);
  - *Winter Hall* (A minor);
  - *Hearthside* (nights, E minor, no percussion).

  Each is a soft pulse lead with light arpeggios, a triangle bass, a quiet pad, a touch of echo and almost no percussion. Every piece loops seamlessly, and the next piece takes over only at the end of a loop.
- **Ambience** follows the camera:
  - birdsong by day (spring most, winter hardly at all);
  - the river where water is in view;
  - wind, stronger in autumn and winter and when zoomed out;
  - rain;
  - hammering near building sites;
  - footsteps when zoomed in on busy streets;
  - market murmur.
- **Controls.** Separate music and sound volumes, plus mute. Sound starts with the first click, as browsers require.

## The world

Each seed produces a 256×256-tile landmass ringed by sea. Geography is generated, not scattered:

- **Coasts** — shallows and sandy beaches where land meets sea.
- **Highlands** — mountain ranges (impassable) flanked by hills; hills hold **stone**, and hills near mountains hold rarer **iron**.
- **Rivers and lakes** — rivers gather in the highlands, merge into larger rivers and always reach a lake or the sea. They are fordable but slow, and are the best source of fresh water.
- **Fertile soil** — concentrated in well-watered, flat lowland river valleys: prime farmland.
- **Forests and dense forests** — in moist regions; the realm's **timber**. Dense forest is slower to cross and richer in wood.
- **Wild food** — berry thickets and game on moist forest edges: the first food source before farming.

Every tile carries elevation, moisture, fertility, movement cost, resources and a building-suitability score that future planners and citizen AI will read.

### Founding

In keeping with "govern, don't command", the realm chooses its own founding site. It looks for flat, open ground near (but not on) fresh water, with fertile land, timber and stone close by, away from the map edge. A **communal hall** — shared shelter, meeting place and first store — is raised there.

## Citizens

Twelve founding settlers arrive at the hall. Each is an individual with a name, an age, walking speed, four skills (foraging, woodcutting, mining, scouting) with one specialty, and needs: **hunger, energy, health and happiness**. They carry one kind of good at a time, live in the communal hall, and pick up an **occupation** (forager, woodcutter, stone gatherer, scout) from the work they actually do.

### What they do (all autonomous)

- **Gather** wild food, chop trees and gather stone. They walk to the site, work it, carry the harvest home and deposit it in communal storage. Every unit physically travels.
- **Scout** the unknown on planned expeditions (see *Exploration* below). Everyone else reveals what they walk past. The realm only posts work on land it knows.
- **Eat** from storage when hungry, or **forage** directly from bushes if storage is empty.
- **Rest** in the hall when tired.
- **Hunt** game they can see: deer, boar, rabbits and wildfowl. Hunters know where game keeps on explored land and range up to 20 tiles for it. They stalk the animal, throw a spear and carry the meat home as food. Game matters most to a young realm; hunters spare a herd's last animal unless food is critical, and leave thin herds for full ones. Animals bolt from people who come close, and a miss sends them running. Wild sheep and goats are livestock: they are not hunted. Once the realm has a **ranch**, citizens lead them home to its pen, and when food runs short one is slaughtered for its meat, keeping two as breeding stock unless food is critical. Wildlife regrows only beyond the realm's sight, and animals find their way round buildings and water.
- **Go indoors**: someone eating, sleeping, by the hearth, in company, storing goods or at a craft is inside the building, out of sight, until they come out.
- **Idle** when nothing is worth doing.

### How they decide

Each citizen weighs every option with a transparent utility score built from government policy, personal needs, how much the settlement needs that good, their skill, travel distance, how long the job has waited, how much is left at the site, their trade, and whether they have the stamina for the trip. Jobs already taken by someone else are off the table. **Survival comes first**: at critical hunger or exhaustion a citizen drops whatever they're doing. Otherwise they finish what they start, and only reconsider idle time, exploration and rest periodically. A new option must be clearly better before they change their mind.

### The player's role

The player governs through **policies** (below) and can click any citizen to observe them: needs, task, inventory, skills and the reasoning behind their current choice. Selection is purely for observation.

## Government policy

Six policies, each a 0–100 slider expressing **strategic emphasis**, not a workforce quota:

| Policy | Steers | Status |
|---|---|---|
| Food production | Foraging, farming; the planner's interest in farms and granaries | Active |
| Resource gathering | Timber, stone, scouting, crafting; interest in camps, quarries, workshops | Active |
| Housing & construction | How many projects run at once; hauling and building labour; interest in houses and warehouses | Active |
| Commerce | Markets and trade | Unavailable until trade |
| Defence | Watchmen, palisades | Unavailable until militia |
| Infrastructure | Wells now (roads and bridges later) | Active |

- **Relative:** the sliders normalise into percentages over the active policies, so raising one lowers the others' share. The panel shows both the slider and the resulting priority.
- **Gradual:** a change takes about a day to work through the population. People finish the job in hand, and the AI's weights ease towards the new emphasis. The panel shows the projected workforce before the change has taken hold.
- **Never absolute:** no policy can stop people eating or resting. An emergency need overrides any emphasis.
- **Consequences emerge from the simulation, not from scripted penalties.** Neglect food production and the stores are eaten until people must forage for themselves. Pour everything into food and timber and stone stop coming in. The panel warns about looming shortages, neglected policies and idle hands, and the ledger shows yesterday's production and consumption.
- **Presets:** Survival, Balanced development, Economic growth, Expansion, Security. Each sets all six sliders, including those for systems not yet built, which take effect when those systems arrive.
- **Ages:** policies belong to historical ages and depend on gameplay systems. Later ages add new policies to the same panel.

## Settlement development (the player builds, the council advises)

**The player decides what to build and where.** The build catalog (B) lists every building the realm knows, with its footprint and cost. Pick one and move over the map: the footprint shows green where it may stand and red where it may not, with the reason (trees in the way, soil too poor, no reachable door, too far from a hall, a free tile needed between buildings …), plus the site's quality and, for farms, the soil and field-group effect. Click to order it (Shift-click to place several).

**Paths.** The Paths tab has three grades:
- **dirt path:** free;
- **wooden path:** 2 wood a tile;
- **stone path:** 2 stone a tile.

Each grade makes walking quicker than the one below: 0.65, 0.55 and 0.45 of the ground's cost. Pick a grade and drag across the map. Paths go on any land (grass, sand, forest, hills), but not on water, mountains or buildings. Ordering a grade above a tile's current one pays every step between. Road gangs lay the stroke in stretches once the materials are in store, and cancelling returns what wasn't used. The realm still bridges busy fords by itself.

A completed path of any grade prepares its tile for foundations. Cover each rough tile under a building's footprint. Construction clears trees and deposits on prepared tiles when work begins. Farms and wells still need suitable soil and moisture.

**Citizens still do the work.** An ordered building waits until its whole bill of materials is in store, then citizens haul everything to the site and build it. The **build queue** decides which project claims materials and builders first; the player can move a project up, down or to the front. An unfinished building can be cancelled (everything delivered goes back into store). A finished one can be pulled down: citizens do the work, and half its cost comes back when they finish. Stopping the order leaves the building standing. The communal hall cannot be removed.

**Building levels.** Each building has a level from 1 to 5: the age it was finished in or last upgraded to. Reaching an age changes nothing by itself. A building below the current age can be upgraded one level for about 60 % of its cost (plus stone from level 3). The order joins the build queue, waits for its materials, and builders work on the building while it keeps going at half output. A level brings more beds, storage, output, water or room for livestock, and the building's art follows its level: the age styles for levels 1–2, 3–4 and 5, with a bread oven by a house and an inner pen in a ranch at levels 2 and 4. Right-click a building for its menu: the key numbers, the upgrade line with "have / need" for each material or the reason it can't be done, and Upgrade, Demolish and Details. Housing & construction (and Infrastructure for wells) still sets how many hands build.

**The council advises.** The settlement planner keeps assessing needs and ranking them, but places nothing: its assessment marks recommended buildings in the catalog (!), fills the Development view and drives the advisors ("order more houses", "build a well near the homes"). In headless soaks and tests the same planner can still build on its own (`autoBuild`).

**Needs (the council's assessment).**
- Citizens sleeping in the hall want houses.
- Short food stores want farms; a full larder wants a granary.
- Nearly full timber and stone stores want a warehouse.
- More people than the water supports want a well.
- High timber or stone demand wants a lumber camp or quarry.
- A lack of tools wants a workshop.

Each need gets an urgency, and the planner ranks them by urgency × the weight of the policy behind that building. Needs count buildings already planned or under way, so a shortage is never answered twice. The Housing & construction policy weighs housing needs (in auto-build it also sets how many projects run at once).

**Site quality (the catalog's hint, and the planner in auto-build).** Homes gather around the hall and wells, granaries beside the farms, and camps at the forest edge, while quarries keep away from homes. Buildings leave lanes between them (fields may touch), avoid flood-prone riverbanks and steep hills, and keep their doors reachable. Scoring is continuous and slightly jittered, so no two villages look the same. **Symmetry is prized:** a site that lines up with its neighbours' edges or centre lines, or mirrors a building of the same kind across the hall, scores as highly as rich resources, so villages grow in tidy rows and balanced pairs rather than on a rigid grid.

**Farms and fields.** Farms prefer fertile soil but will take ordinary grassland, whose poorer soil yields about a fifth less. Fields that share an edge work as one group: four together share ploughs, hedges and hands and each yields 10 % more, while every farm beyond four crowds the land and costs each 8 %. A path or a free tile between fields (or touching only at a corner) keeps farms independent. The planner never builds a group of more than four; the player may, and pays the crowding penalty. Farmers at work walk the furrows of their own field instead of standing at the gate.

**Building is physical.**
- A project starts only once the settlement can reserve its whole bill of materials.
- Citizens then carry every log and stone from storage to the site, and builders work shifts until it is done.
- The player watches the stakes go in, material piles grow, and scaffolding rise with the building inside it.
- Buildings wear out, and repairs go through the same reserve → haul → build steps.

**Effects.**
- Houses: beds, and a happier household.
- Farms: food, following soil and season.
- Granaries and warehouses: storage. Full stores waste the surplus and stop gathering.
- Wells: water. A water shortage makes everyone unhappy.
- Lumber camps and quarries: nearer drop-off points and better yields.
- Workshops: tools, which make all work faster.
- Free beds, spare food and content people attract newcomers, closing the growth loop.

**Paths emerge.** Every footstep wears the ground. Well-trodden routes become footpaths, which are quicker to walk and so attract more traffic, while forgotten ones grow over. Later the Infrastructure policy will upgrade busy footpaths into dirt and paved roads.

## Survival: people, needs and seasons

**People live whole lives.**
- Founders arrive as couples and single adults. Singles marry, couples raise children in a house of their own, and grown children move out.
- Children play and eat, but never work. Elders slow down, rest more, and eventually die of old age.
- Lifespans are compressed (four years per year of the calendar), so generations turn over within a session.

**Needs drive behaviour.**
- Citizens eat, drink and rest on their own. Rest also helps them recover from stress caused by cold, crowding, hazards and nearby Red Ones or thick vines.
- When several needs are critical at once, citizens prioritise drinking, then eating, then resting.

**The year turns.**
- Spring is muddy, summer warm and thirsty, and autumn brings the best harvest. Winter is cold, snowbound, hungry and nearly barren: fields lie almost fallow and wild food stops regrowing.
- Each home burns firewood every day, much more in winter, so autumn is for filling the granary and the woodpile. Stored food spoils, slowly in a granary and in the cold.

**Growth has to be earned.**
- Children are born only into homes with room, in a settlement with food, health, contentment, stability and warm hearths.
- Newcomers come only to a free house in a stable, well-fed, warm settlement. Failing settlements lose households.
- Growth therefore levels off where the land, the harvest and the woods can no longer support more people. No hard cap is needed.

**Reading the settlement.**
- Stability blends food security, housing, health, happiness, warmth and water.
- The Settlement tab shows it with population structure, growth, causes of death and history. The player responds through policy, never by commanding people.

## Settlement defences

In the Settlement Age, order fences, gates and defensive towers in the Build menu. Fence and wall sections join along their edges. Citizens and raid parties walk through completed gates. Red Ones attack a nearby barrier until it breaks.

Fences and gates have 10 health. Stone walls and towers have 20. Each Red One strike takes 1 health. Research Stone wall construction in the Agricultural Age to unlock stone walls. An operating tower lights flaming arrows at its rooftop brazier and automatically fires on nearby Red Ones.

Raid party members follow the player's movement and attack orders. Their four needs pause until the party is disbanded, then resume from their previous values.

## The management interface

The world map is always the main view. Around its edges:

- **Status bar.** Who and when (settlement, historical age, year, season, temperature), the stores, and the vital signs: happiness, health and stability. Hover any figure to learn what drives it. Gold appears greyed out until trade exists.
- **Dock.** Eight panels: Government, Settlement, Population, Resources, Economy, Technology, World map, Chronicle. Each opens in a drawer beside the map. Systems that aren't in the game yet are shown locked, with what it takes to unlock them, rather than hidden or faked.
- **The council.** Advisors, each with a remit, watch the settlement and speak up when something is wrong.
  - They explain *why*: "the stores hold 80 food; the fields bring in about 12 a day against 13 eaten; winter fields yield a quarter; they run out around day 6 of winter".
  - They suggest what policy could do about it, and the player can jump straight to that policy.
  - They don't nag: each concern is raised once, withdrawn only when it's safely resolved, rests before it can return, and can be dismissed.
- **The chronicle.** The settlement's history, written as it happens: founding, buildings, births and deaths, newcomers and leavers, the turning seasons, anniversaries, milestones, shortages beginning and ending, and the council's changes of policy. It can be filtered by positive news, warnings and crises.

## Exploration

The realm begins knowing only what the founders surveyed: a few dozen tiles around the hall. Everything else is black.

- **What people see.** Everyone reveals the land around them as they go about their work; scouts see further, and the hall and buildings keep their surroundings in view. Land nobody can see right now stays on the map, darkened, as it was last seen. A felled forest or a new path out there only shows when someone goes back.
- **Expeditions.** The Exploration policy decides how much effort goes into scouting. The settlement picks the most promising unknown region (large, near, not obviously impassable) and a fit volunteer sets out with rations and a waterskin. They chart a chain of survey points, eat and drink as they go, and camp when tired. They come home when the rations run out, there's no water, it turns cold, they fall ill, or they've been away long enough. Nobody sets out in winter, and a small settlement can spare only one scout.
- **Discoveries.** Fertile valleys, forests, rivers, lakes, coastlines, stone and iron deposits, mountain passes and promising places for a new settlement, each with a name. News found near home is known at once; a scout's findings are known only when they get back, and are lost if they don't.
- **Suitability.** An overlay rates the *known* land for a future settlement (ground, fertile soil, water, timber, stone). It never rates what nobody has seen, and shows the player where expansion could go.
- **Council and chronicle.** The chronicle records what was found and by whom. Advisors speak up when building stalls because no stone or timber is known within reach, when farms have nowhere fertile to go, when a promising site is reported, and when exploration is neglected.

## Expansion (Phase 9)

- **A real undertaking.** The player only points out roughly where a new settlement should go. The council picks the exact site and checks it against the founding requirements: people to spare, surplus food, timber and stone, a stable home settlement with its people housed, charted and suitable land with timber and stone within reach, room of its own, a walkable route, and fit weather. Every requirement is shown with its numbers, so an unmet one tells the player what to work on.
- **The expedition.** Approving it takes supplies from the stores and sends willing households (never the old or sick). They walk with what they carry, eat from it, drink where they can and camp at night. Fords and rough ground injure people and can sweep stores away. If nobody survives, the expedition is lost. Those who arrive raise the communal hall; from then on the settlement plans, builds, gathers, grows and feeds itself like the first.
- **Many settlements, one government.** Realm policies apply everywhere; any settlement may set its own value for a policy (a quarry town that puts gathering first, say). The player compares settlements in the Settlements panel and steps between them with [ and ]; every other panel describes the settlement in view.
- **Specialisation and migration.** What a settlement becomes follows from its land: fertile valleys farm, forest towns fell timber, settlements near outcrops quarry. Households move, on foot, to settlements with clearly better work, housing, food and quality of life, which gradually balances the realm without any micromanagement.

## Hazards and emergency governance (Phase 12)

Things go wrong because of how the realm lives, and the council always sees them coming.

| Environment | People | Politics |
|---|---|---|
| Drought, flood, wildfire, severe winter, crop failure, resource depletion | Disease, famine, overcrowding, poor sanitation, unemployment, poverty | Civil unrest, tax resistance (excessive taxation), banditry, trade disruption, corruption, regional dissatisfaction |

- **Risk comes from conditions.** Each settlement's risk of every hazard is reassessed daily from named causes the player can see and change. Felled woods raise the risk of drought and floods. A river on the doorstep and buildings on low ground raise flood risk. Dry summers and droughts make wildfires likely. Too little firewood and too few houses make a hard winter dangerous. Crowding, too few wells, hunger and floodwater spread disease. Low stores bring famine. Heavy taxes on unhappy people bring unrest. Long unpaved routes, idleness and poverty bring bandits. A realm larger than it can govern, distant towns and fat treasuries invite corruption. A settlement much worse off than the capital grows dissatisfied. Each year's weather (a dry, wet or cold year) is rolled in spring and announced by the almanac in the chronicle.
- **Warning, then danger, never a bolt from the blue.** At 35 % a risk is a warning: the advisor responsible says so, with the causes and what to do, and the chronicle records serious ones. A hazard can strike only after its risk has stayed at warning level for the difficulty's warning period (6 days Gentle, 4 Standard, 2 Harsh), and in its season. The chance then rises with the risk.
- **Cascades.** Events feed each other's risks. Drought brings crop failure and wildfire. Flood brings disease, poor sanitation and trade disruption. Crop failure leads to famine, and famine to unrest and banditry. Unemployment brings poverty and unrest. Their effects also run through the ordinary simulation: poorer harvests empty the stores, damaged houses push people back into the hall, sickness keeps workers home, and strikes slow everything.
- **Disasters and conditions.** Disasters (drought, flood, fire, winter, blight, outbreaks, bandit raids, cut routes) run their course. Conditions (famine, overcrowding, poor sanitation, unemployment, poverty, unrest, tax resistance, corruption, dissatisfaction, depletion) last while their causes do. Fixing the causes ends them, so good governance is the real cure.
- **Emergency governance.** Seven temporary measures, ordered per settlement for 5–10 days. Each has a daily price, lapses if it cannot be paid, and has a short cooldown, so none can be left on for ever:
  - **Food rationing:** less eaten, but unhappiness and weaker work.
  - **Disaster recovery:** repairs and shorter disasters, for timber, stone, gold and labour.
  - **Medical response:** fewer fall ill and the sick recover faster, for food, firewood, gold and labour.
  - **Emergency construction:** faster building, for long hours, waste and gold.
  - **Evacuation:** floods and fires hurt almost no one, but work falls by 40 %.
  - **Trade assistance:** merchants bring more food and firewood, at premium prices and gold.
  - **Increased security:** banditry, unrest and corruption fall, but guards leave work, people feel watched, and it costs gold and food.

  The advisors recommend the fitting measure and can order it in one click.
- **Difficulty:**
  - **Peaceful:** risks are shown, but nothing strikes.
  - **Gentle:** rare, milder events, long warnings, plenty of respite.
  - **Standard.**
  - **Harsh:** frequent, severe events, short warnings, little respite.

  Difficulty sets frequency, severity, warning time, event length, the respite between events and how many can run at once in one settlement. It can be changed at any time in the Hazards panel.
- **The Hazards panel (Z)** shows events under way with their effects and remedies, every emergency measure with its price, each risk with its causes and how soon it could strike, what is in effect now, past events and the difficulty.

## Civilisation progress (Phase 11)

The realm moves through five historical ages. Each one has a focus and asks the player a different question. Progress comes from what the realm achieves, not from what it spends.

| Age | Focus | What opens | Decision it asks |
|---|---|---|---|
| I. Settlement Age | Survival and permanent settlement | Gathering, basic farming, wooden houses, the communal store and warehouses, wells, footpaths and dirt roads, scholars at the hall | Feed, house and warm a dozen people before winter |
| II. Agricultural Age | Food security and population growth | Crop rotation, raised granaries, improved tools and workshops, better housing, specialised workers, writing and scriptoria, bridges | **Open fields** (more grain, less foraging) or **Craft villages** (better gathering and faster learning of skills) |
| III. Commercial Age | Specialisation and regional expansion | Currency and treasuries, taxation, markets and merchants, trade routes, improved roads, guild workshops, bookkeeping, settlement charters | **Free markets** (no tolls, more merchants, less tax tolerated) or **Guild charters** (more tools and knowledge, fewer merchants) |
| IV. Kingdom Age | Administration, security, public services | Regional administration, advanced engineering and paved roads | **Crown administration** (taxes tolerated, people less happy) or **Chartered towns** (happier, faster building) |
| V. Imperial Age | Large-scale civilisation | Advanced manufacturing, large-scale infrastructure, advanced commerce, advanced regional governance | **Imperial bureaucracy** (four more settlements) or **Patronage of learning** (much faster research, happier people) |

- **Earned, not bought.** The next age can be proclaimed only when the realm meets every requirement: people, days of food in store, daily output, stability, knowledge gathered, technologies of the current age, roads of a given standard and (later) a number of settlements. The Technology panel shows each one with live progress.
- **Proclaiming is a decision.** When everything is met, the Chancellor says so. The player proclaims the age from the Technology panel and must choose one of its two charters. The other is closed for good. A charter is a permanent trade-off, not a bonus.
- **Strategy changes with the age, not just the numbers.** Coin, taxes and paid road works do not exist before Currency. Markets and trade wait for Markets and merchants, granaries for Raised granaries, workshops and the Industry policy for Improved tools, bridges for Bridge building. Better road grades need Improved roads and Advanced engineering. The number of settlements the realm can govern grows by age (2, 3, 3, 5, 8) and through technologies and charters, so expansion has to be planned around administration.
- **Knowledge and research.** Scholars study at the communal hall (two places) and in scriptoria (two more each, once Writing is known). Every day's goods also teach a little (learning by doing). The scholars research one technology at a time, choosing the cheapest, most wanted one by the council's priorities. Each field follows a policy: agriculture (Food production), industry (Industry, or Resource gathering before it exists), commerce (Trade, Taxation), civic life (Housing and construction), engineering (Infrastructure), learning (the new **Research** policy). The Research policy also decides how many people study rather than work.
- **Planned, never faked.** Hunting, livestock, mills, fortifications, castles, professional guards, hospitals, schools, universities, cultural institutions and diplomacy appear in the tree and the age lists marked *planned*, with the reason. They cannot be researched and change nothing until those systems exist.
- **The tree.** The technology tree (button in the Technology panel) shows every technology in its age, with prerequisite lines, state (known, researching, available, locked, planned), research progress, benefit and the age it needs.

## A connected economy (Phase 10)

- **Goods are somewhere.** Every unit of food, timber, stone, firewood or tools is either in a settlement's stores or on a cart. Gold is the same: a settlement's treasury, or a merchant's purse. Nothing teleports.
- **Local prices.** Each settlement knows what it wants to hold of each good. Prices rise as stock falls below that and fall as it piles up, so a quarry town's stone is cheap and a farming village's dear.
- **Merchants act on their own.** A market town with a cart and a free adult sends the most profitable load to a neighbour, sells it, and brings back something its home lacks. Trade continues until prices differ by no more than the cost of carting. Re-exporting imports, two-way trade in one good, and selling to a town that has plenty are all ruled out.
- **Fragility.** A settlement that imports a large share of a good depends on the route. Spring floods close fords, carts lose loads at fords, merchants die on the road, and the chronicle warns which settlements will go short.
- **Roads grow from use.** Footpaths wear in where people walk. The player lays dirt, wooden and stone paths from the build catalog. In the self-building mode (`autoBuild`), the settlement itself upgrades busy ways where traffic and trade are heavy, paid from its own timber, stone and gold. Either way it bridges fords that matter. Better roads mean faster carts, wider markets and busier roads.
- **The player governs the economy** through policy only: Trade (how readily surpluses are sold), Industry (workshops and crafting), Infrastructure (how soon roads are improved) and Taxation (revenue against happiness). The Economy panel and the trade overlay show what is happening and why.

## Current state (Phase 14)

Everything from Phase 13, plus:
- a main menu: continue, new game with seed and difficulty, load, settings, how to play and credits;
- save games: named slots, autosave, export and import, and recovery from damaged saves;
- an in-game menu;
- a debug overlay;
- a faster simulation;
- a QA suite of whole-realm invariants.

**Saving and the menu (design).**
- The player always has a way back: saving over a slot keeps its previous version, and a damaged save offers that version instead.
- Autosaves never touch the player's own slots.
- Quitting to the menu autosaves.
- The game pauses while the in-game menu is open.
- A save captures the realm exactly: loading continues it precisely as it would have gone on.

## Previous state (Phase 13)

Everything from Phase 12, plus presentation: seasonal and animated terrain, animated citizen sprites by trade and activity, buildings by construction stage and age, crop growth, day and night with lit windows and campfires, smoke, leaves, rain and snow, original chiptune music and ambience with volume controls, the art and sound gallery and the asset register.

## Previous state (Phase 12)

Everything from Phase 11, plus hazards: eighteen hazards with risks from conditions and named causes, warnings before anything strikes, cascading events, yearly weather, seven emergency measures with costs, four difficulty settings, hazard advice and chronicle entries, and the Hazards panel.

## Previous state (Phase 11)

Everything from Phase 10, plus civilisation progress: five historical ages with measured requirements, proclamation with an exclusive charter per age, knowledge from scholars and from work, policy-driven research over 35 technologies (11 marked planned), the Research policy, the scriptorium, gating of buildings, features, road grades and settlement numbers by technology and age, the Technology panel and the technology tree.

## Previous state (Phase 10)

Everything from Phase 9, plus the regional economy: treasuries and taxes, markets and prices, merchants, carts and trade routes, disruption, road upgrades and bridges, the Trade, Industry and Taxation policies, the Economy panel and the trade overlay.

## Previous state (Phase 9)

Everything from Phase 8, plus expansion: founding requirements, expeditions, independent settlements, per-settlement policy overrides, the Settlements panel, camera navigation between settlements, and migration.

## Previous state (Phase 8)

Everything from Phase 7, plus exploration: three-state fog of war, the Exploration policy, scouting expeditions, named discoveries, the settlement suitability overlay, and their chronicle entries and advice.

## Previous state (Phase 7)

Everything from Phase 6, plus the management interface: status bar, eight panels, advisors, chronicle and tooltips.

## Previous state (Phase 6)

Everything from Phase 5, plus:
- The life course, households and migration.
- Seven needs, plus health, with autonomous responses.
- Seasons, spoilage and firewood.
- Settlement metrics, stability and the Settlement tab.

## Previous state (Phase 5)

Implemented:
- Geographic world generation, and automatic founding with a communal hall.
- Autonomous settlers with needs and skills, and a utility AI with task reservations.
- Gathering, hauling, building, farming and crafting.
- Exploring with fog of war.
- The government policy engine.
- The autonomous settlement planner, and the full construction life cycle with physical material delivery.
- Production, tools, housing, water, repairs, immigration and organic footpaths.
- Panels: governance (policies and development), the citizen inspector with reasoning, the tile inspector, the minimap and the HUD.

## Open design questions

- Policy granularity: realm-wide vs per-settlement policies (leaning: realm-wide defaults with per-settlement overrides).
- Win/lose conditions vs. sandbox: likely sandbox with optional goals/scenarios.
- How visible the utility AI's reasoning should be in normal play (the inspector currently shows the full factor breakdown — great for debugging, maybe too much for players).
- Whether surplus goods should spoil or cost upkeep, so stockpiling has a downside. (Partly answered: storage now has capacity, and the surplus is wasted.)
- Should the player ever be able to *veto* a planned project (still not placing buildings), or is policy the only lever?
- Scale target: how many citizens before needing the worker + LOD simulation.
