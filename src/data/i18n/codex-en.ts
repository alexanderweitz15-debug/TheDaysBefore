// English codex texts (GDD 15), tone "dry": factual, an occasional laconic remark.
import type { CodexId } from '../codex';
import { codexTexts } from './codex-helper';

export const CODEX_EN = codexTexts<CodexId>({
  // Pathogens
  viral: [
    'Viral pathogen',
    'Spread by bites, 40 % per hit, incubation up to 90 seconds. Some corpses rise again. Mass is answered with mass firepower, risers with burning. The standard case, and still the most common cause of losses.',
  ],
  bacterial: [
    'Bacterial pathogen',
    'Slow but waterproof: it lives in contaminated water and ground. Incubation two to four minutes, corpses stay down. Fire, decontamination and a secured waterworks help. Whoever drinks the water had it coming.',
  ],
  fungal: [
    'Fungal pathogen',
    'Low infection chance, long incubation, plenty of patience. Half of the corpses grow into fruiting bodies after three minutes. Spores travel with wind and rain. Fire, fungicide and cold work. Barely visible in thermal view.',
  ],
  parasitic: [
    'Parasitic pathogen',
    'At 60 % per hit and 20 to 40 seconds incubation it is the fastest pathogen. It travels through animals and the sewer. Fire, light and sealed manholes slow it down. Distance is the cheapest weapon.',
  ],
  chemical: [
    'Chemical-mutagenic pathogen',
    'Gas clouds carry the pathogen, gas masks and wind stop it. A fifth of the corpses rise after ninety seconds. Explosives work well. Only appears in eras where chemistry still counted as progress.',
  ],
  // Zombie types
  walker: [
    'Walker',
    'The backbone of every horde. Slow, tough, dangerous in numbers. Falls to any weapon, just not fast enough when there are many.',
  ],
  sprinter: [
    'Sprinter',
    'Fast, and faster at night. Looks for gaps in the defense. MG nests and barbed wire take the momentum away.',
  ],
  screamer: [
    'Screamer',
    'Its scream calls zombies within 80 meters and makes them faster for 10 seconds. Put snipers on it first.',
  ],
  colossus: [
    'Colossus',
    'Tears down walls, gates, vehicles and radio masts. 1,500 hit points, 30 % armor. Anti-armor and artillery, in good time please.',
  ],
  patientZero: [
    'Patient Zero',
    'Double hit points, an aura that speeds up neighbors and every ability of its family. If it dies in the first two minutes, the spread slows noticeably.',
  ],
  bloater: [
    'Bloater',
    'Swollen and unstable. Bursts into a 6 meter toxic cloud on death. Kill at range or burn, do not celebrate in melee.',
  ],
  acidSpitter: [
    'Acid spitter',
    'Ranged attack at 15 meters. The acid eats armor off walls and vehicles. Snipers and mortars reach it before it settles in.',
  ],
  plagueHost: [
    'Plague host',
    'Leaves contaminated ground and poisons water on contact with river or waterworks. Decontamination and fire clean up behind it.',
  ],
  sporeCarrier: [
    'Spore carrier',
    'Emits spore clouds and barely reacts to noise. Almost invisible in thermal view. Fire and fungicide solve the problem, hope does not.',
  ],
  myceliumGrower: [
    'Mycelium grower',
    'Settles and becomes a nest. The mycelium carpet slows and infects. Flamethrowers and incendiary rounds before the nest stands.',
  ],
  fruitingBody: [
    'Fruiting body',
    'Stationary, 800 hit points, 40 % armor. A spore burst every 30 seconds up to 40 meters. Artillery and fire. Do not charge it.',
  ],
  host: [
    'Host',
    'On death the parasite jumps to a human within 3 meters. Killing it up close has a price. Fire and distance.',
  ],
  larvaSwarm: [
    'Larva swarm',
    'A point cloud of 20 larvae, fast, moving through the sewer. Single shots are wasted. Area weapons and flamethrowers.',
  ],
  puppeteer: [
    'Puppeteer',
    'Zombies within 60 meters avoid mines and traps and go for weak points. It flees from combat and shuns light. Floodlights, snipers, drones.',
  ],
  gasWraith: [
    'Gas wraith',
    'Forms in gas clouds, hard to see in smoke and gas, immune to gas. Wait for the wind, then explosives.',
  ],
  armorSkin: [
    'Armor skin',
    'Calcified skin: 60 % armor against small arms. Fire, explosives and heavy caliber are the better choice. Small arms are the worse one.',
  ],
  rat: [
    'Infected rat',
    'Small, fast, carries the pathogen of its family. Uses the sewer. Sealed covers and area weapons work against rats.',
  ],
  dog: [
    'Infected dog',
    'Very fast, carries the pathogen of its family. Comes out of nowhere and is gone again. Area weapons, MG.',
  ],
  crow: [
    'Infected crow',
    'Flies over walls and carries the pathogen on. Walls do not help here. Flak and area weapons do.',
  ],
  // Units
  infantry: [
    'Infantry',
    'Standard squad: balanced, cheap, usable anywhere. Rifles work on everything that is not armored.',
  ],
  militia: [
    'Militia',
    'Raised from conscripts, not bought. Quick to arrive, weak, morale-sensitive. Better than nothing, but not by much.',
  ],
  mgTeam: [
    'MG team',
    'High rate of fire, ideal behind walls and at chokepoints. Eats ammunition and hates flanks.',
  ],
  sniperTeam: [
    'Snipers',
    'Long range and precision for screamers, spitters and puppeteers. Pointless against masses.',
  ],
  mortar: [
    'Mortar',
    'Area fire at distance. Civilians in the target area count as collateral damage. The estimate in the target circle is meant seriously.',
  ],
  engineers: [
    'Engineers',
    'Build, repair, clear. Seal manholes. Without them the defense exists on paper only.',
  ],
  riotPolice: [
    'Riot police',
    'Shields and patience. Hold lines and corridors, kill little. Good for civilians, bad against colossi.',
  ],
  medics: [
    'Medics',
    'Heal squads, collect samples from special zombies and run quarantine. No samples, no pathogen analysis.',
  ],
  incendiary: [
    'Fire squad',
    'Incendiary rounds and flamethrowers. Burns corpses, mycelium and nests, keeps bacteria and parasites down. Fire jumps to neighboring buildings, so think ahead.',
  ],
  cbrn: [
    'CBRN defense',
    'Protective suits and filters. Removes spores and toxins, decontaminates ground and water and holds checkpoints. Does not shoot, does not need to.',
  ],
  // Mutations
  keratinized: [
    'Keratinization',
    'Trigger: mostly small arms. Effect: 25 % less small arms damage. Drawback: 20 % more fire damage.',
  ],
  fireSkin: [
    'Fire skin',
    'Trigger: mostly fire. Effect: 30 % less fire damage. Drawback: 15 % more explosive damage.',
  ],
  pressureProof: [
    'Pressure-proof',
    'Trigger: mostly explosives. Effect: 25 % less explosive damage. Drawback: 10 % less speed.',
  ],
  filterLung: [
    'Filter lung',
    'Trigger: mostly gas and chemicals. Effect: immune to gas. Drawback: 20 % more small arms damage.',
  ],
  insulated: [
    'Insulated',
    'Trigger: mostly electric and EMP. Effect: half the effect of EMP and electric fences. Drawback: 15 % fewer hit points.',
  ],
  mineSense: [
    'Mine sense',
    'Trigger: many mine kills. Effect: avoids minefields. Drawback: gathers in front of them, which artillery appreciates.',
  ],
  climber: [
    'Climber',
    'Trigger: walls held for a long time. Effect: 10 % climb walls. Drawback: 20 % fewer hit points.',
  ],
  swarmSense: [
    'Swarm sense',
    'Trigger: many sniper kills. Effect: special types move under cover of the mass. Drawback: clumping, ideal for area weapons.',
  ],
  // Mechanics
  infection: [
    'Infection',
    'A hit can infect. During incubation the infected look normal, then they turn. Chance and incubation time depend on the pathogen family. Quarantine and medicine lower the risk.',
  ],
  outbreak: [
    'Outbreak',
    'Warning signs raise outbreak pressure until it is full or the countdown ends. Investigating them buys time and knowledge. Ignoring them buys experience.',
  ],
  mutationSystem: [
    'Mutating horde',
    'Every 30 seconds the lab measures which damage type the horde was exposed to over the last three minutes. Above 40 % share the mutation pressure rises. When it is full, new zombies and a quarter of the existing ones carry the mutation. Mixed armament is the counter. Each mutation lowers vaccine efficacy by 15 percentage points.',
  ],
  research: [
    'Research',
    'Applies to the running mission only. Branches: pathogen analysis, weapons, construction, logistics, reconnaissance. Pathogen analysis needs samples from expeditions or from special zombies that medics collect. Genome sequencing shows mutation pressure as a bar.',
  ],
  vaccine: [
    'Vaccine',
    'Three stages: analysis, prototype, mass vaccination. The vaccinated are immune at a fixed share. Every active mutation lowers the efficacy. It never becomes perfect, only better.',
  ],
  regiments: [
    'Regiments',
    'Troops are bought as regiments and placed on a building or a spot. Each has four levels, and a higher level means more squads. It picks targets, refills and replaces losses from its own strength. Disbanding returns a share.',
  ],
  regimentOrders: [
    'Hold and Seek & Destroy',
    'A regiment knows two orders. Hold stays in the building or on the spot, Seek & Destroy leaves it and hunts zombies in range. There are no more orders, which saves nerves.',
  ],
  resources: [
    'Money, Material, Personnel',
    'These are the three resources. Money comes from taxes, material from workshops and demolition, personnel from conscription of the population. Draft too many and you pay in morale and taxes.',
  ],
  supply: [
    'Supply',
    'Ammo, fuel, food, power and medicine flow automatically from the matching buildings. There is no stockpile to manage, only a warning when supply gets thin. Then protect that building.',
  ],
  walls: [
    'Walls and Gates',
    'Walls are built as an outline: set at least four points, double-click confirms. You place gates yourself on an existing wall, and civilians pass only there. Flying zombies ignore all of it.',
  ],
  expeditions: [
    'Expeditions',
    'A squad of free forces and helpers drives into the outskirts: village, depot, research station, crash site. One to four minutes, with a risk estimate. Event cards with decisions arrive on the way. After the outbreak only by helicopter.',
  ],
  sewer: [
    'Sewer',
    'Parasites use the sewer to bypass barriers. Engineers seal manholes. A sealed cover stays shut until someone breaks it open.',
  ],
  spores: [
    'Spores',
    'Fungal zombies release spores that wind and rain spread. Anyone standing in the cloud gets infected. Fire, fungicide and CBRN defense clean up. Cold slows them.',
  ],
  gas: [
    'Gas clouds',
    'Chemical pathogens spread through gas. Wind sets the direction, gas masks protect. Gas wraiths form inside the cloud and are immune to it.',
  ],
  contamination: [
    'Contaminated ground and water',
    'Bacteria stay behind in ground and water. Walking on it and drinking it are risky. Decontamination by helpers and CBRN defense restores the area. Secure the waterworks first.',
  ],
});
