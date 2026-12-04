# Übergabe sim-engine (Stand M1 A1 + A2)

## Architektur
- math/trig.ts: Sin/Cos-Tabelle 4096 Einheiten, atan2Angle; nur + − × ÷ sqrt.
- map/generate.ts: terrain → main-roads → districts (mit Bahn) → blocks (rekursive Teilung) → roads (Wasser-Schnitt, Brücken, Rastern) → graph → sites (Stadion, Schlüsselorte, Evakuierung) → sewer-sectors; Ufer-Reparatur in validate.ts, Prüfung, Retry mit deriveSeed. hashCityMap.
- horde/: pool.ts (SoA, Free-List LIFO), spatial-hash.ts (8-m mit Summentabelle; CellBuckets 4 m), flow-field.ts, zombie-move.ts, engine.ts.
- world.ts (CityWorld): Karte, Bewohner, erstes Flow-Field vor Tick 0 fertig.

## Tick
Zivilisten-Hash nur bei civiliansDirty; alle 40 Ticks Zielprüfung (nur wenn kein Flow-Feld läuft); Flow-Feld mit maxCellsPerTick, Austausch am Stück; Zombie-Buckets; moveZombies: Zielsuche 25 m gestaffelt ((slot+tick)%10==0), sonst Flow, Rauschen, Separation (max 8 Nachbarn), Tempo-Klemme, Gleiten mit Zellprüfung (begehbar, < maxPerCell).

## Determinismus
Nur core/rng; Sim-Strom deriveSeed(seed, 1). Slots aufsteigend. Map/Set nie iterieren mit Wirkung. fround vor Zellberechnung, 5 % Rand beim Spawn. Kein Potenzoperator. hash(): Karten-Hash, RNG, Pools, Zellzähler, Flow-Zustand inkl. dist.

## Leistung
7–10 ms bei 30.000 Zombies + 20.000 Zivilisten; 70 % Separation in dichten Mengen; Bucket-Aufbau ~1 ms. Generierung mittel ~50 ms.

## Abweichungen vom GDD
1. Flow-Field nur neu bei Änderung der Ziel-Blöcke, dann ganze Karte (über Ticks verteilt), keine Teil-Neuberechnung je Block.
2. Separation über 4-m-Zellen statt 8-m-Hash; 8-m-Hash nur für Zivilisten.

## Offen
- A3 Zivilisten-Alltag (cell/civilianCells pflegen, civiliansDirty); Ziel-Signatur gröber machen, sonst rechnet das Flow-Field dauernd.
- LAYOUT (map/layout.ts) und ENGINE (horde/engine.ts) nach src/data; eigener Dichtewert für Zivilisten.

## Fallen
graph.ts: Brückenstücke enden exakt an Uferpunkten (4 m Überstand nur beim Malen). cellAt klemmt am Rand. Ziel-Blöcke im Flow-Field sind Flags. writeSection endet bei out.count.

## Nachtrag A3 (Zivilisten-Alltag)
- population/routine.ts, pathing/cost-field.ts: gemeinsame Flow-Fields je Kategorie (Wohnen, Arbeit, Markt) und 4x4-Cluster (medium 29 Felder, ~7 MB), Ziel Türzellen, Straßen halbe Kosten (81 % gehen auf Straßen). Einmalig mit Budget in den ersten ~95 Ticks.
- Kein Dichtelimit in der Zivilisten-Bewegung (Gegenströme blockieren sonst). Eigener Wert CIVILIAN_MOVEMENT.maxPerCell = 6 nur beim Platzieren.
- Zombie-Flow-Ziel: Signatur über Ziel-Blöcke, Hysterese 1,0/0,5, Neustart höchstens alle 400 Ticks, Auffrischung nach 1200. Zivilisten-Hash alle 5 Ticks.
- map/layout.ts und horde/engine.ts gelöscht, Werte in src/data. Nächster Leistungshebel: Separation (~10 ms von ~11,5).

## Nachtrag M2 A0/A1 (für A2)
- Struktur: world.ts (CityWorld, Systeme in GDD-4-Reihenfolge) auf gemeinsamem SimState (state.ts: Pools, Zellzähler, ct CivilianTraits, zt ZombieTraits, corpses, routine, zones, noise, density, flow, outbreak, infection, counters, placeAround). world-setup.ts (Bewohner, Spawns, Zentrum), horde/goals.ts (Zombie-Ziele mit Hysterese), population/routine-move.ts.
- infection/: attack.ts (Angriffe, hitCivilian, killCivilian, removeCivilian, initCivilian), incubation.ts (startOutbreak, Verwandlung, aufstehende Leichen, Infektionsfeld), outbreak.ts (Patient Null, Verlangsamung, Reifegrad, Tabelle), corpses.ts.
- horde/: zombie-traits.ts (Typtabellen, spawnZombie, killZombie), zombie-density.ts (Anzahl/Schwerpunkt je 16-m-Zelle jeden Tick, für Wahrnehmung und Abstoßung), screamer.ts. Lärm: systems/noise.ts (Abklingen alle 20 Ticks).
- Zustände: pool.kind = Verhalten (CS_* in population/civilian-traits.ts); Infektion getrennt in ct.turnTick (>= 0 infiziert), writeCivilians schreibt Infizierte als incubating. Heute gesetzt nur sheltered (zones.tryShelter, noch von keiner Bewegung aufgerufen) und panic/alerted (zones.breach/remove). Treffer setzt ct.panic = 1. Panik-Logik fehlt.
- population/zones.ts: feste Slots, zoneOfCell, Korridor-Maske, Führungsmaske guided (16 m), Kapazität aus Gebäudezellen, Breach, publish (Version höchstens alle 20 Ticks), views(). Befehle in applyCommand verdrahtet, ungetestet. debugField('safety') = null.
- A2-Einhaken: Wahrnehmung/Panik als Schritt 5 am Anfang von step über s.density.query und s.noise.sample, gestaffelt (CIVILIAN_ALERT.scanIntervalTicks). Stadtalarm outbreak.startTick + cityAlarmDelayS. Fluchtbewegung nach moveRoutine; Routine bewegt nur kind == routine. Unbegleitete Alarmierte nach Hause über routine.home-Felder.
- Sicherheitsfeld: eigener CostFieldSolver (pathing/cost-field.ts) mit eigenem Kosten-Array: stepCost x 4, Korridor x corridorCostFactor, Abstoßung aus density + 30 m. Kosten nur zwischen Jobs ändern. Doppelpuffer Richtungen. Start bei zones.goalsVersion-Wechsel oder alle recomputeEveryTicks, Saat zones.goalCells, Budget SAFETY_FIELD.cellsPerTick.
- Zähler: sheltered über zones.tryShelter/leave/Freigabe; incubating, civiliansDead in attack.ts; zombiesKilled killZombie; outbreakTick startOutbreak. Neue Arrays in world.hash.
- Leistung: Ausbruch ~2 ms; + 30.000 Zombies 12,8 ms avg, p95 17,5 ms (Separation ~10 ms). Mess-Skript scratchpad/ob.mts (EXTRA, TICKS).
- Fallen: Free-List LIFO (Tests: s.placed[0], nicht Slot 0). Zivilisten nur über removeCivilian entfernen, Zombies nur über spawnZombie/initZombie. applyCommand setzt s.tick = max(s.tick, cmd.tick). zones.rebuild erzeugt Closures (nur bei Änderung). findTarget überspringt Inkubierende.

## Nachtrag M2 A2/A3
- Neu: pathing/safety-field.ts (eigener CostFieldSolver, Doppelpuffer, Debug 255 an Zone bis 1, 0 unerreichbar; Neustart nur bei Zieländerung oder Zombie-Maske in ≥ 12 groben Zellen, Kostenpass über mehrere Ticks), population/perception.ts (Schritt 5, gestaffelt), population/flight-move.ts. s.safety auf SimState; perceive zuerst in step, moveFlight nach moveRoutine.
- Regeln: unwissende Routine-Zivilisten ignorieren Zombies; gewarnte verstecken sich zuhause, Zombies brechen ein (0,5 je Angriff, Türlärm); Inkubierende verhalten sich normal; Rennen nur unter Bedrohung, Ausdauer 15 s bei 5 m/s, Erholung 0,25/s; Stadtalarm 30 s + bis 180 s gestaffelt, 70 % folgen; Führung bleibt nach Eintritt in Führungsbereich; Korridor-Führung 100 m.
- Viral vorläufig: infectChance 0,6, Inkubation 10–30 s, Patient Null 1,8 m/s (siehe DECISIONS).
- Leistung: volle Ausbreitung bis 19.800 Zombies 6,0 ms avg; + 30.000 extra 12–14 ms avg, p95 ≤ 18 ms.
- Tests: infection/spread.test.ts (~90 s), civilians.test.ts (~50 s) – schwer, ggf. getrennt laufen lassen.

## Nachtrag M3 (Kampf und Bau)
- Neu: src/sim/combat/ (units, unit-path, unit-move, fire, explosion, projectiles, fx, line, test-fixtures), src/sim/structures/ (structures, structure-system). Tests combat.test.ts, structures.test.ts (40).
- Wegfindung: A* auf 4-m-Raster mit Knotenbudget pro Tick und Wegglättung; Straßengraph verworfen (kennt keine Bauwerke/Plätze). Kein Weg-Cache.
- units-Sektion: ids[i] == UnitView.id, kind = UNIT_TYPE_ORDER-Index. FX sammeln sich bis writeFx. startBudget-Option, Mörser-Streuung bei ungesehenem Ziel.
- Abweichungen: Linien in 8-m-Segmente mit eigener id; Lärm einmal pro Sekunde je feuerndem Trupp; Zombie-Dichte vor der Bewegung gebaut; Tore blockieren Zombies immer, Menschen nur geschlossen; Sprengladungen zerstören Bauwerke, aber keine Stadtgebäude/Brücken (Karte unveränderlich); Draht wirkt erst fertig gebaut; Wachturm 2 m Radius.
- Offen: Tor in bestehende Mauer setzen, facing ignoriert, Polizei-Korridorbonus, Sanitäter behandeln Infizierte, Moral durch HQ/Offiziere.
- Leistung: medium-30k-10k 12,8/18,5 ms (avg/p95), Ausbruch + 30.000 + 200 Trupps + 2 km Mauern 12,6/17,3, nach 2 min 14,9/17,8; Spitzen bis 31 ms.

## Nachtrag M4 A1–A3 (Wirtschaft, Bevölkerung, Phasen)
- Neu: src/sim/economy/ (economy.ts, production.ts, population.ts, mission.ts, mission-view.ts, test-fixtures.ts, 3 Testdateien, 25 Tests). Geändert: state.ts, world.ts (Setup, Schritt 4, Befehle, mission(), Hash), units.ts (Preis-Parameter, Munition aus Vorrat), fire.ts (Nachladen am HQ aus Vorrat), structures.ts/structure-system.ts (Material, x1,25 nach Ausbruch, Bautempo).
- Daten ergänzt in economy.ts: ECONOMY_RULES, STRUCTURE_MATERIAL, Miliz-Werte in POPULATION, Moral-Erfolge/Erlass-Ziel/Freiwillige.
- Freier Modus bitgleich: Wirtschaft und Mission werden nur im Szenario gehasht.
- Abweichungen: Erlass-Moral als Beitrag zum Moral-Ziel (nicht Drift). Warnzeichen-Keys `warning.<key>`.
- Offen: Miliz als eigener Typ 'militia' (seit M4 in core und data/units/present.ts, bisher als Infanterie gebaut), Panik-Erlasse (curfew, martialLaw) und frühere Panik bei niedriger Moral, Patient Null erreicht auf Seed 11 erst nach ~5.000 Ticks Menschen.
- Leistung: 30k/10k 9,3/12,0 ms, Ausbruch 10,0/12,9, Kampf 9,5/12,9, Generierung 154 ms.

## Nachtrag M4-Nacharbeit
- Miliz: Wehrpflichtige bilden Trupps 'militia' (moraleLossFactor 2, notPlaceable in data/units/present.ts; loseMorale in unit-damage.ts/units.ts). PlaceUnit 'militia' abgelehnt.
- Patient Null: nächste Stelle im Umkreis 400 m um den Ort mit ≥ 25 Zivilisten im 24-m-Fenster (crowdNear/firstChain in sim/economy/mission.ts, infectCivilian in infection/attack.ts); erste Kette: PHASES.patientZeroFirstChain = 8 nächste Zivilisten infiziert (GDD 6: "erste Infektionskette"). Seeds 11/22/33: 942/1.906/1.183 Ticks bis Verteidigung.
- eco.panicRiseFactor(): curfew/martialLaw panicFactor × MORALE.lowMoralePanicFactor (1,5 unter strikeBelow) in population/perception.ts.
- Offen: Mission.pzX/pzY ist der Ort, nicht die tatsächliche Erscheinungsstelle.

## Nachtrag M5 (Sieg, Auswertung, Speichern)
- Neu: src/sim/outcome/ (result.ts, score.ts, recorder.ts, debrief.ts + Tests), src/sim/save/ (codec.ts, blocks.ts, world-save.ts, save-fixtures.ts, save.test.ts), world-hash.ts (hash()), restoreWorld in world.ts. Statistik-Hooks in attack, incubation, explosion, unit-damage, zombie-traits, structures; Scratch-Kennzeichnung für das Speichern in flow-field, cost-field, safety-field, unit-path, routine.
- Festlegungen: HQ fällt nach 20 s überrannt; Kern gehalten = HQ steht und < 40 Zombies im Innenring; holdUntilS und Schnell-Sieg ab Tick 0, Halten braucht laufenden Ausbruch; kein Sieg vor Ausbruch; Infektionsfläche = 16-m-Zellen mit Zombies/Inkubierenden; Surrender im Freimodus ignoriert.
- Ursachen-Parameter: hqOverrun {zombies, squads}; wallLost, noAntiArmor {zombies, colossi, antiArmor}; lateOutbreakResponse {squads}; zoneBreached {pct}; ammoOut keine. Neue Keys (core): Ursachen populationLost, timeLimit, collateral, lowMorale; Momente ammoOut, firstSoldierLost.
- Spielstand mittel (30.700 Zombies, 19.200 Zivilisten): 2,76 MiB roh, 1,17 MiB gzip; Speichern 121 ms, Laden ~0,7 s; Zivilisten-Felder werden beim Laden neu berechnet.
- Leistung Freimodus: 9,2/11,4 ms (30k/10k), Missionsmodus + 0,67 ms alle 20 Ticks, + 0,5 ms alle 200 Ticks.

## Nachtrag M5b (Auftragssystem)
- Neu: src/data/orders.ts (garrisonCapacity(floors, footprintCells) = floors × cells / 14, 1..6, Sim und UI), src/sim/orders/ (orders.ts, order-system.ts, garrison.ts, orders.test.ts, 16 Tests). Geändert: combat/(units, unit-move, unit-damage, fire, targeting, line), state.ts, world.ts, world-hash.ts, infection/attack.ts, structures/structure-system.ts.
- PlaceUnit spawnt am HQ (Missionsmodus) bzw. an der Position (Freimodus), immer idle in der Reserve. Zuteilung nächster Trupp zuerst, Ersatz bei Verlusten; holdUntilLosses verlässt bei 50 % und wird ersetzt.
- DefendLine: Posten 3 m hinter der Linie, Feindseite = mehr Zombies, sonst weg vom HQ/Kartenmitte, alle 2 s neu. HoldZone: höchste Gebäude zuerst, Rest auf Straßenposten, säubert Zone (aggressiv: Zone + Reichweite). OccupyBuilding: nicht beißbar, halber Schaden, +3 m Sicht je Stockwerk, schießt aus dem Gebäude; Integrität sinkt unter Druck, bei 0 Rauswurf mit 25 % Schaden, Auftrag lost. Reserve verteidigt HQ in 80 m.
- Offen: Integrität regeneriert nicht; MoveUnits-Trupps verlassen Auftrag und zählen nicht als Reserve.
- Leistung: 200 Trupps in 22 Aufträgen + 31k Zombies 11,5/15,1 ms; updateOrders 0,03 ms.

## Nachtrag M6 A1–A3 (Familien, Mutation, Forschung)
- Neu: src/sim/horde/specials.ts, src/sim/infection/{hazards,sewer}.ts, src/sim/mutation/mutation.ts, src/sim/research/{research,expeditions}.ts, src/data/{research,expeditions}.ts; Tests families.test.ts (21), mutation.test.ts (12), research.test.ts (13).
- Overlays spores/gas/contamination im 8-m-Raster; MissionView.sewer, expeditionTargets, erweiterte Forschungsansicht; Kodex-Speicherung über Reihenfolge von CODEX_ENTRIES (src/data/codex.ts, nur anhängen).
- Festlegungen: Mutation, Proben, Forschung, Kodex und Tiere nur in Missionen (auch viral, GDD 8 Typ 18); Larvenschwarm: Einzeltreffer max. eine Larve, Fläche ungedeckelt; Kanaldeckel: Kosten beim Befehl, Pioniere 20 s im 40-m-Umkreis; Expeditionsziel einmal pro Mission; Myzel verlangsamt nur Trupps.
- Leistung: 30k/10k 12,1/16,5 ms; 3.000 Spezialtypen je Familie 12,4–12,9 ms mittel.
- Balance offen: Brandtrupp ist bei gleichem Budget gegen fast alle Familien bester Konter (nur Pilz: Mörser).
- Nicht umgesetzt: Bauplan-/Aufklärungsbelohnungen der Expeditionen, ABC-Checkpoints, Lichtscheu Puppenspieler (M7).
- Core neu (nach A3): StructureKind 'fungicide', FX 'fire' (param Radius), SewerView.infested.

## Nachtrag M5c-A (Regimenter, 3 Ressourcen)
- data/economy/economy.ts: StockId (Ressourcen + Versorgung), PERSONNEL, SUPPLY_START, SUPPLY; Miliz entfernt; investigateCost.money.
- sim/economy/economy.ts: alle Bestände in STOCKS (money, material, personnel, ammo, fuel, food, power, medicine, research); R.money statt R.budget; Geld zusätzlich in counters.budget (resources.money spiegelt). Neu draw(), canPay(), pay(), supply(), demand/delivered/coverage, recruited.
- production.ts: Bedarf/Lieferung je Versorgung, closeSupplies -> Deckungsgrad 0..1 (Strom = Erzeugung/Bedarf). recruit(): Pool = Bevölkerung × (Wehrpflicht % + 0,25 × Helfer %) + Freiwillige − Rekrutierte; 3 %/min × Moral/100.
- Mangel: Trupps füllen in Missionen überall mit 50 % Depotrate nach; Sanitäter verbrauchen Medizin; Forschung kostet beim Start Geld (8 je Punkt), Impfung zieht Medizin.
- Regimenter (sim/orders/regiments.ts): je Regiment ein Auftrag (OK_BUILDING bei Garnison, sonst OK_POINT, Posten im 6-m-Ring); fill()/Reserve überspringen Regimentstrupps; Gebäude fällt -> Posten um das Gebäude neu. S&D: bewaffnete Trupps verlassen Posten (US_FREE, aggressiv), suchen nächsten Zombie-Schwarm per Ringsuche im Dichteraster innerhalb huntRadiusM (0 = Stadt), Rückkehr bei 0 Zielen. Ausbau füllt auf nächste Stufe auf (ersetzt Verluste); Auflösen gibt Personal × DISBAND_PERSONNEL_RETURN × Stärke zurück. Hash erst ab erstem Kauf. REGIMENT_RULES in data/regiments.ts.
- Expedition: Regiment 'expedition', Trupps kehren am HQ zurück, dann zum Posten.
- structures.ts: placePerimeter schließt Ring; Tor auf Mauer ersetzt Stück (splitWall baut Reste mit gleichem Zustand/HP-Anteil).
- M6-Reste: burnArea -> FX 'fire'; Sewer.trafficAt -> infested (60 s, noch Konstante).
- Offen: Jagdfeld zum nächsten Menschen + Sieg 'stranded' (STRANDED in data/scoring.ts) + 3 Tests; 14 alte Wirtschaftstests auf 3 Ressourcen; Typfehler budget in orders.test.ts; fungicide (Core jetzt da); Bench wiederholen (outbreak-medium +10,2 %).

## Nachtrag M5c-A2
- Jagen: horde/reach.ts, hunt.test.ts; Zombies folgen immer dem Feld zum nächsten Menschen (Zivilisten, Trupps, Garnisonen), Mauern durchbrechbar, Wasser/Gebäude trennen; Feld nur bei lebenden Zombies. FLOW_FIELD: goalMinIntervalTicks 100, goalRefreshTicks 400.
- Sieg 'stranded': outcome/stranded.ts in result.ts, Moment zombiesStranded; braucht ≥ 1 lebenden Zombie; Inkubierende, aufstehende Leichen, infizierte Soldaten, Kanaldeckel zählen als Bedrohung; 4 Tests.
- Fungizid: STRUCTURES.fungicide, STRUCTURE_RULES.fungicide {radiusM, sporesPerS, powerDemand}, STRUCTURE_MATERIAL 50.
- S&D: Regimenter verteilen sich auf verschiedene Schwärme, bleiben dran, ohne Sicht bis 4 m heran, jagende Trupps ×1,5 Tempo (REGIMENT_RULES.closeInM, huntSpeedFactor).
- Wirtschaftstests auf 3 Ressourcen; SEWER.infestedWindowS als Daten.
- Bench: 30k/10k ~8,9 ms (p95 ~10–11), alle 22–26 % besser als Referenz.

## Nachtrag M6-Konter
- Szenario/Score: sim/combat/counter-scenario.ts (Karte 31337 klein, Posten 264/206, Horde 2700 + 180 Tiere in 6 Wellen alle 20 s, Budget 4350, Munition jede Sekunde aufgefüllt). score = (kills − left − 2·losses − 2·infected − 2·breakthroughs) × Budget/ausgegeben; left = am Ende lebende Zombies (inkl. Fruchtkörper). Seeds 101/202, Mindestabstand 10 %.
- Tests: combat/counters.test.ts (Seed 101 je Familie, ~6 min, gehört in SLOW-Liste) + Mutationstest (MG einseitig -> keratinized reproduzierbar, gemischt -> keine). Volle Tabelle: `pnpm tsx bench/counters.ts` (Exit 1 bei Verfehlung).
- Familien-Multiplikatoren (FamilySpec.weakness, jetzt auch viral) in data/pathogens/families.ts; Typpanzer smallArmsArmor 0,6 für Sporenträger/Myzelwucherer; SPECIAL_BEHAVIOUR.sniperSkips ['larvaSwarm'].
- Neue Regeln: Flächenwaffen mit Massenschutz (areaMaxTargets: Schaden × cap/Anzahl), gasImmune in hitZombie, ABC-Trupp Sprühwaffe (Gas-Fläche + Hazard-Räumung, cbrnSprayClear), Mörser-Nahverteidigung (sidearm, eigener Scan-Takt) und Besatzungs-Sichtweite MORTAR.crewSpotRadiusM 70, soldierInfections im Recorder.
- Pilz: Leichen getöteter Zombies werden mit FamilySpec.killedCorpseRiseChance (0,8) nach corpseRiseDelayS zu Fruchtkörpern (GDD 8 „wächst aus Leichen“), Brandmunition verbrennt sie; Fruchtkörper selbst nie. Outbreak.killedRiseTick zieht rng nur bei Chance > 0.
- Offen: parasitär -> Scharfschützen nicht erreichbar (Durchsatz; Flammen klar vorn), Test als it.fails markiert; Entscheidung Hauptagent.
- Abweichungen GDD: ABC Reichweite 18/dps 60, Scharfschützen dps 80, Mörser dps 150 r 8 cap 10.

## Nachtrag M6-Konter 2 (parasitär -> Pioniere)
- Regel: RegimentSpec.sealRadiusM (Pioniere 200). orders/regiments.ts autoSeal: je Regiment der nächste unversiegelte Kanaldeckel im Radius um den Posten, den kein anderes Regiment bearbeitet. Bezahlt wird über sealManhole (SEWER.sealCost), ein Trupp läuft hin, die Arbeit läuft über updateSewer (sealRadiusM, sealS). Danach geht der Trupp zurück auf den Posten. Nur bei Ausbruch mit Route 'sewer'. Neue Hash-Felder sealTarget/sealUnit (erst ab erstem Regiment). Test in families.test.ts (sewer).
- Szenario: COUNTER_SCENARIO.sewer (parasitär): Die Menschen-Horde steigt aus offenen Kanaldeckeln ≤ 130 m vom Posten, bei allen versiegelt bleibt sie unten. Tiere kommen über Land. Wellen ab 120 s, jeder Mix bekommt 600 Reserve dazu, Verbrauchtes zählt als ausgegeben. COUNTER_MIXES jetzt mit 'engineers', mixed unverändert ohne Pioniere.
- Bench 9,4 -> 11,7 ms: Der Stand vor M6 (05d85cb) misst auf derselben Maschine gleich (11,4 ms). Der Anstieg liegt also an der Maschine, nicht am Code. medium-30k-10k hat keine Einheiten, deshalb wirkt der M6-Kampfcode dort nicht.

## Nachtrag M7-A (Tageszeit, Wetter, Wind, Licht, Feuer, Funk)
- Neu: src/sim/environment/ (environment.ts, fires.ts, light.ts, radio.ts, environment.test.ts 9, fires.test.ts 8); Save-Test „environment“ in save/save.test.ts. SimState: env, fires, light, radio. Hash-Abschnitt 0x6d37 erst ab Nutzung (env aktiv, Feuer benutzt oder Funk an), freier Modus ohne Feuer bleibt bitgleich.
- Geändert: world.ts (Schritt-Reihenfolge: updateEnvironment nach missionTick, updateFires/updateLight nach updateHazards, updateRadio nach evaluateOutcome; debugField fire/smoke/light; buildingStates()/buildingStatesVersion), world-hash.ts, save/world-save.ts (statische Arrays übersprungen), mission-view.ts, zombie-move.ts (Tempo je Typ, Feuer-Barriere), specials.ts (Sporen), hazards.ts (shift/shiftGrid, Wasser), outbreak.ts (envFactor), production.ts/population.ts (Treibstoff, Nahrung, Strom, Stromausfall, Hitze-Moralziel), targeting.ts/fire.ts (Sicht, Scharfschützen im Nebel), unit-path.ts + line.ts (A*-Aufschlag und Glättung meiden Feuer), routine-move/flight-move (Zivilisten betreten kein Feuer), explosion.ts (burnArea entzündet, Explosionen beschädigen/entzünden Gebäude), structures.ts/regiments.ts/mutation.ts (Funk), garrison.ts (evict exportiert).
- Umwelt nur in Missionen aktiv (setupEnvironment aus ScenarioDef.season/startWeather/startDayPhase); freier Modus Mittag/klar/windstill, außer setupEnvironment wird aufgerufen (Tests, Bench). Eigener RNG-Strom 7 für Wetter und Feuer, verschiebt den Sim-Strom nicht.
- Wetter: Zeitplan aus Wetterperioden (Dauer gleichverteilt 60..300 Spielminuten), Vorhersage = echter Zeitplan, Schritte 60 min (30 mit Forschung 'drones', Annahme). Wirkungen ungeskaliert aus WEATHER_EFFECTS; Intensität nur für die Darstellung. Wind driftet zum Zielwert der Periode (WEATHER_CHANGE.windByWeather); Sporen, Gas, Rauch wandern in ganzen 8-m-Zellen mit hazardDriftShare.
- Feuer: Gebäude (Zustand intakt/beschädigt/brennend/Ruine, Brennstoff burnDurationS, Nachbarn bis 12 m Abstand) und Bodenfeuer im 8-m-Raster (Straße 20 s, Vegetation 90 s, verbrannte Vegetation -1). Brennende Gebäude: Integrität 0, Garnison raus, nicht mehr besetzbar. Bodenfeuer verbrennen Sporen/Myzel/Boden und Leichen; kein Schaden an Zombies (Balance unverändert).
- Licht: Tageslicht, Laternen alle 40 m und Fenster nur bei gridPowered, Brände, Mündungsfeuer (lastShot < 1 s). Sicht = Wetter × (0,4 + 0,6 × Licht) × Rauch; Ziel sichtbar, wenn Schütze oder Ziel gut genug sieht.
- Datenänderungen: FIRE.spreadPerS 0,01 -> 0,002 (sonst brennt jede Stadt ab), WEATHER_CHANGE.meanDurationMin 40 -> 180 (Spielminuten), neue Schlüssel in DAY_NIGHT, WEATHER_CHANGE, FIRE; fog.sniper 0,3. Funk: Ereignisse powerOut, fireSpreading, weatherChange, regimentLost neu; RADIO_LOG_SIZE 40, RADIO_RULES (Priorität, Abklingzeit, Parameter), RADIO_DETECT in data/radio/messages.ts.
- Nicht umgesetzt (kein System da): Funkreichweite (env.radioRange), Luftunterstützung (env.airSupportAccuracy, Rauch), „Träger platzen früher“, Scheinwerfer/Leuchtgeschosse/Fahrzeuglichter, Tageslänge aus Einstellungen.
- Leistung: medium-30k-10k 12,0/16,4, outbreak 12,0/17,0, combat 11,5/15,0 ms; Regen+Wind+Nacht+20 Brände (Skript, nicht in bench/run.ts) 11,0–11,4 / 12,8–15,0 ms gegenüber 11,7–12,1 ohne. gen-medium 213 ms rot gegen Referenz 182, aber HEAD misst in derselben Sitzung 321–339 ms gegen 232–259 ms mit M7-A (Maschinenlast); statische Feuer- und Lichtdaten werden erst bei Bedarf gebaut.

## Nachtrag M5d-A (Gewinnbarkeit, Neulings-Bot)
- Neu: src/sim/bots/ (harness.ts playMission/IDLE_BOT, novice.ts NoviceBot, setups.ts, novice.test.ts 6 Siege, novice-controls.test.ts 4 Gegenproben; zusammen ~75 s, parallel in zwei Dateien). Bot sieht nur Karte, MissionView, zones(), structures(), Zähler; Regeln in RULES (novice.ts): Wehrpflicht 20 %, ein Umbau, Mauerring um den Kern (kleinster Ring, dessen Zone das Ziel fasst, max. 60 % Geld/75 % Material), Tor weg von der Quelle, Schutzzone, weitere Zonen nur wenn die Mauerzone das Ziel nicht fasst (bis 2 x Ziel), gebrochene Zone neu setzen, Garnison auf den bekannten Quellort (L1-Markierung, Briefing), Kauf G/MG/G/S/MG/G mit Ausbau auf Stufe 2, S&D nur bei Ziel Ausrottung.
- Regel HQ-Grundversorgung: ECONOMY_BUILDINGS.hq.outputsPerMin { ammo 600, fuel 10, food 20 } (läuft über run(), ruht bei überranntem HQ). Recorder: ammoOut auch bei Deckung < 1. Tests, die leere Lager brauchen, laufen mit withoutBaseSupply() (economy/test-fixtures.ts).
- Werte: L1 population 1500, evacuationShare 0.134 (Ziel 200 bleibt); L2 population 1200, Sieg hold 300 s statt eradication; Quellbach Geld 12000, Material 1600, evacuationShare 0.3.
- Ursachen gefunden: (1) ANIMALS.perOutbreak = 30 Tiere (viral: Hunde 8 m/s) beim Ausbruch in jeder Mission machen jeden viralen Ausbruch stadtweit (L2: 31 Zombies in Sekunde 1, 90 Infizierte nach 10 s); mit 0 bis 8 Tieren wird L2 auf 2 von 3 Seeds in ~5 min ausgerottet. (2) Quellbach: Seuchenwirte verseuchen den Stausee (Wasser 1,0, 2 Infektionen/s stadtweit), Ratten über die Kanalisation; Ausrottung für Neulinge unerreichbar, Sieg nur über Schutzzonen. (3) Gebrochene Zone bleibt gebrochen, ein Infizierter genügt.
- Offen: Gegenprobe "alle Regimenter am Rand" verliert L1, gewinnt aber L2 (hold) und Quellbach (Zonen) gleich gut; Schutzzonen sind gratis und entscheiden. L2 Seed 0 braucht 21 min. tests/m5-run3 Test 3 (20x20-m-Zone fasst 200) bleibt it.fails: nur mit 100 % Gebäudefläche erfüllbar, also nur über die Kapazitätsregel.
- Nachtrag Tiere (Entscheidung 2026-12-04): ANIMALS.perOutbreak 6, releaseAfterS 120 (Outbreak.animalsAt, releaseAnimals() in incubation.ts, gehasht), Hund 6 m/s; Begründung GDD 8 Typ 18 (2 bis 8 m/s, nahe rennendem Menschen 5 und Sprinter 4,5). Tests: families.test (verzögerte Freisetzung), outcome.test clearInfection bricht ausstehende Tiere ab, debrief.test Erstbild. Quellbach-Briefing-Hinweis: Key scenario.quellbach.hint (m6-de/en), die UI zeigt ihn noch nicht.
- L2 mit Ausrottung (Pop. 1200) nach der Tier-Änderung: Seed 0x5e2402 Niederlage 1301 s, 0x5e2403 Sieg 274 s, 0x5e2404 Sieg 253 s. Nicht 8 bis 12 min, also bleibt hold 300 s (Sieg 612 s / 513 s). Gegenprobe "Rand" jetzt auf L2: gewinnt mit unter halber Punktzahl (650 statt 1720, 883 statt 2845); L1 gewinnt sie inzwischen gleich gut (Schutz-Lektion).
