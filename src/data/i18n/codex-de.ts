// German codex texts (GDD 15), tone "Trocken": factual, an occasional dry remark.
import type { CodexId } from '../codex';
import { codexTexts } from './codex-helper';

export const CODEX_DE = codexTexts<CodexId>({
  // Pathogens
  viral: [
    'Viraler Erreger',
    'Übertragung durch Bisse, 40 % je Treffer, Inkubation bis zu 90 Sekunden. Ein Teil der Leichen steht wieder auf. Gegen Masse hilft Masse an Feuerkraft, gegen Aufsteher hilft Verbrennen. Der Standardfall, und trotzdem der häufigste Grund für Verluste.',
  ],
  bacterial: [
    'Bakterieller Erreger',
    'Langsam, aber wasserfest: Der Erreger sitzt in verseuchtem Wasser und Boden. Inkubation zwei bis vier Minuten, Leichen bleiben liegen. Feuer, Dekontamination und ein gesichertes Wasserwerk helfen. Wer das Wasser trinkt, hat es verdient.',
  ],
  fungal: [
    'Pilzerreger',
    'Niedrige Ansteckung, lange Inkubation, hohe Geduld. Die Hälfte der Leichen wächst nach drei Minuten zu Fruchtkörpern aus. Sporen reisen mit Wind und Regen. Feuer, Fungizid und Kälte wirken. Im Wärmebild kaum zu sehen.',
  ],
  parasitic: [
    'Parasitärer Erreger',
    'Mit 60 % je Treffer und 20 bis 40 Sekunden Inkubation der schnellste Erreger. Er reist durch Tiere und die Kanalisation. Feuer, Licht und versiegelte Kanaldeckel bremsen ihn. Abstand ist die billigste Waffe.',
  ],
  chemical: [
    'Chemisch-mutagener Erreger',
    'Gaswolken tragen den Erreger weiter, Gasmasken und Wind halten ihn auf. Ein Fünftel der Leichen steht nach anderthalb Minuten auf. Sprengstoff wirkt gut. Tritt nur in Epochen auf, in denen Chemie noch als Fortschritt galt.',
  ],
  // Zombie types
  walker: [
    'Läufer',
    'Das Rückgrat jeder Horde. Langsam, zäh, in Massen gefährlich. Fällt jeder Waffe zum Opfer, nur eben nicht schnell genug, wenn es viele sind.',
  ],
  sprinter: [
    'Sprinter',
    'Schnell und nachts noch schneller. Sucht Lücken in der Verteidigung. MG-Nester und Stacheldraht nehmen ihm den Schwung.',
  ],
  screamer: [
    'Brüller',
    'Sein Schrei ruft Zombies im Umkreis von 80 Metern und macht sie 10 Sekunden lang schneller. Scharfschützen zuerst auf ihn ansetzen.',
  ],
  colossus: [
    'Koloss',
    'Reißt Mauern, Tore, Fahrzeuge und Funkmasten ein. 1.500 Lebenspunkte, 30 % Panzerung. Panzerabwehr und Artillerie, bitte rechtzeitig.',
  ],
  patientZero: [
    'Patient Null',
    'Doppelte Lebenspunkte, eine Aura für schnellere Nachbarn und alle Fähigkeiten seiner Familie. Stirbt er in den ersten zwei Minuten, verlangsamt sich die Ausbreitung spürbar.',
  ],
  bloater: [
    'Fäulnisträger',
    'Aufgebläht und instabil. Platzt beim Tod zu einer Giftwolke von 6 Metern. Auf Distanz töten oder verbrennen, nicht im Nahkampf feiern.',
  ],
  acidSpitter: [
    'Säurespucker',
    'Fernangriff auf 15 Meter. Die Säure frisst Panzerung von Mauern und Fahrzeugen. Scharfschützen und Mörser erreichen ihn, bevor er sich einrichtet.',
  ],
  plagueHost: [
    'Seuchenwirt',
    'Hinterlässt verseuchten Boden und vergiftet Wasser bei Kontakt mit Fluss oder Wasserwerk. Dekontamination und Feuer räumen hinter ihm auf.',
  ],
  sporeCarrier: [
    'Sporenträger',
    'Stößt Sporenwolken aus und ist kaum lärmempfindlich. Im Wärmebild fast unsichtbar. Feuer und Fungizid lösen das Problem, Hoffnung nicht.',
  ],
  myceliumGrower: [
    'Myzelwucherer',
    'Setzt sich fest und wird zum Nest. Der Myzelteppich verlangsamt und infiziert. Flammenwerfer und Brandmunition, bevor das Nest steht.',
  ],
  fruitingBody: [
    'Fruchtkörper',
    'Stationär, 800 Lebenspunkte, 40 % Panzerung. Sporenstoß alle 30 Sekunden bis 40 Meter weit. Artillerie und Feuer. Nicht dagegen anlaufen.',
  ],
  host: [
    'Wirt',
    'Beim Tod springt der Parasit auf einen Menschen im Umkreis von 3 Metern. Wer ihn nahe tötet, zahlt dafür. Feuer und Abstand.',
  ],
  larvaSwarm: [
    'Larvenschwarm',
    'Eine Punktwolke aus 20 Larven, schnell und durch die Kanalisation unterwegs. Einzelschüsse sind Verschwendung. Flächenwaffen und Flammenwerfer.',
  ],
  puppeteer: [
    'Puppenspieler',
    'Zombies im Umkreis von 60 Metern umgehen Minen und Fallen und greifen Schwachstellen an. Er flieht vor Kampf und scheut Licht. Scheinwerfer, Scharfschützen, Drohnen.',
  ],
  gasWraith: [
    'Gasgespenst',
    'Entsteht in Gaswolken, ist in Rauch und Gas schwer zu sehen und immun gegen Gas. Wind abwarten, dann Sprengstoff.',
  ],
  armorSkin: [
    'Panzerhaut',
    'Verkalkte Haut: 60 % Panzerung gegen Kleinkaliber. Feuer, Sprengstoff und Großkaliber sind die bessere Wahl. Kleinkaliber ist die schlechtere.',
  ],
  rat: [
    'Infizierte Ratte',
    'Klein, schnell, trägt den Erreger ihrer Familie. Nutzt die Kanalisation. Gegen Ratten helfen versiegelte Deckel und Flächenwaffen.',
  ],
  dog: [
    'Infizierter Hund',
    'Sehr schnell, trägt den Erreger ihrer Familie. Kommt aus dem Nichts und ist wieder weg. Flächenwaffen, MG.',
  ],
  crow: [
    'Infizierte Krähe',
    'Fliegt über Mauern und trägt den Erreger weiter. Mauern helfen hier nicht. Flak und Flächenwaffen schon.',
  ],
  // Units
  infantry: [
    'Infanterie',
    'Standardtrupp: ausgewogen, billig, überall einsetzbar. Gewehre helfen gegen alles, was nicht gepanzert ist.',
  ],
  militia: [
    'Bürgerwehr',
    'Wird aus Wehrpflichtigen aufgestellt, nicht gekauft. Schnell da, schwach, moralanfällig. Besser als nichts, aber nicht viel.',
  ],
  mgTeam: [
    'MG-Trupp',
    'Hohe Feuerrate, ideal hinter Mauern und an Engstellen. Frisst Munition und hasst Flanken.',
  ],
  sniperTeam: [
    'Scharfschützen',
    'Große Reichweite und Präzision für Brüller, Spucker und Puppenspieler. Gegen Massen sinnlos.',
  ],
  mortar: [
    'Mörser',
    'Flächenfeuer über Distanz. Zivilisten im Zielgebiet gelten als Kollateralschaden. Der Schätzwert im Zielkreis ist ernst gemeint.',
  ],
  engineers: [
    'Pioniere',
    'Bauen, reparieren, räumen. Versiegeln Kanaldeckel. Ohne sie steht die Verteidigung nur auf dem Papier.',
  ],
  riotPolice: [
    'Bereitschaftspolizei',
    'Schilde und Geduld. Hält Linien und Korridore, tötet wenig. Gut für Zivilisten, schlecht für Kolosse.',
  ],
  medics: [
    'Sanitäter',
    'Heilen Trupps, sammeln Proben von Spezial-Zombies und betreuen Quarantäne. Ohne Proben keine Erregeranalyse.',
  ],
  incendiary: [
    'Feuertrupp',
    'Brandmunition und Flammenwerfer. Verbrennt Leichen, Myzel und Nester, hält Bakterien und Parasiten klein. Feuer springt auf Nachbargebäude über, bitte mitdenken.',
  ],
  cbrn: [
    'ABC-Abwehr',
    'Schutzanzüge und Filter. Entfernt Sporen und Gifte, dekontaminiert Boden und Wasser und hält Kontrollpunkte. Schießt nicht, braucht es auch nicht.',
  ],
  // Mutations
  keratinized: [
    'Verhornung',
    'Auslöser: überwiegend Kleinkaliber. Wirkung: 25 % weniger Kleinkaliber-Schaden. Nachteil: 20 % mehr Feuerschaden.',
  ],
  fireSkin: [
    'Feuerhaut',
    'Auslöser: überwiegend Feuer. Wirkung: 30 % weniger Feuerschaden. Nachteil: 15 % mehr Explosivschaden.',
  ],
  pressureProof: [
    'Druckfest',
    'Auslöser: überwiegend Explosives. Wirkung: 25 % weniger Explosivschaden. Nachteil: 10 % weniger Tempo.',
  ],
  filterLung: [
    'Filterlunge',
    'Auslöser: überwiegend Gas und Chemie. Wirkung: immun gegen Gas. Nachteil: 20 % mehr Kleinkaliber-Schaden.',
  ],
  insulated: [
    'Isoliert',
    'Auslöser: überwiegend Elektrik und EMP. Wirkung: halbe Wirkung von EMP und Elektrozaun. Nachteil: 15 % weniger Lebenspunkte.',
  ],
  mineSense: [
    'Minenspürsinn',
    'Auslöser: viele Minentote. Wirkung: umgeht Minenfelder. Nachteil: sammelt sich davor, was Artillerie freut.',
  ],
  climber: [
    'Kletterer',
    'Auslöser: lange gehaltene Mauern. Wirkung: 10 % überklettern Mauern. Nachteil: 20 % weniger Lebenspunkte.',
  ],
  swarmSense: [
    'Schwarmsinn',
    'Auslöser: viele Scharfschützen-Tote. Wirkung: Spezialtypen bewegen sich in Deckung der Masse. Nachteil: Ballung, ideal für Flächenwaffen.',
  ],
  // Mechanics
  infection: [
    'Infektion',
    'Ein Treffer kann infizieren. Der Infizierte wirkt während der Inkubation unauffällig, dann wird er zum Zombie. Inkubationszeit und Wahrscheinlichkeit hängen von der Erregerfamilie ab. Quarantäne und Medizin verringern das Risiko.',
  ],
  outbreak: [
    'Ausbruch',
    'Warnzeichen erhöhen den Ausbruchsdruck, bis er voll ist oder der Countdown abläuft. Wer sie untersucht, gewinnt Zeit und Wissen. Wer sie ignoriert, gewinnt Erfahrung.',
  ],
  mutationSystem: [
    'Mutierende Horde',
    'Alle 30 Sekunden misst das Labor, welcher Schadensart die Horde in den letzten drei Minuten ausgesetzt war. Über 40 % Anteil steigt der Mutationsdruck. Ist er voll, tragen neue Zombies und ein Viertel der vorhandenen die Mutation. Gemischte Bewaffnung ist die Gegenmaßnahme. Jede Mutation senkt die Impfstoffwirkung um 15 Prozentpunkte.',
  ],
  research: [
    'Forschung',
    'Gilt nur für die laufende Mission. Zweige: Erregeranalyse, Waffen, Bau, Logistik, Aufklärung. Erregeranalyse braucht Proben von Expeditionen oder von Spezial-Zombies, die Sanitäter einsammeln. Genomsequenzierung zeigt den Mutationsdruck als Balken.',
  ],
  vaccine: [
    'Impfstoff',
    'Drei Stufen: Analyse, Prototyp, Massenimpfung. Geimpfte sind zu einem festen Anteil immun. Jede aktive Mutation senkt die Wirkung. Perfekt wird er nie, nur besser.',
  ],
  regiments: [
    'Regimenter',
    'Truppen werden als Regimenter gekauft und auf ein Gebäude oder eine Stelle gesetzt. Jedes hat vier Stufen, mehr Stufe heißt mehr Trupps. Es wählt Ziele, füllt nach und ersetzt Verluste aus eigener Stärke. Auflösen gibt einen Teil zurück.',
  ],
  regimentOrders: [
    'Halten und Suchen & Vernichten',
    'Ein Regiment kennt zwei Befehle. Halten bleibt im Gebäude oder auf der Stelle, Suchen & Vernichten verlässt es und jagt Zombies im Umkreis. Mehr Befehle gibt es nicht, das spart Nerven.',
  ],
  resources: [
    'Geld, Material, Personal',
    'Das sind die drei Ressourcen. Geld kommt aus Steuern, Material aus Werken und Abriss, Personal aus der Wehrpflicht der Bevölkerung. Wer zu viele einzieht, zahlt mit Stimmung und Steuern.',
  ],
  supply: [
    'Versorgung',
    'Munition, Treibstoff, Nahrung, Strom und Medizin laufen automatisch aus den passenden Gebäuden. Es gibt kein Lager zu verwalten, nur eine Warnung, wenn die Versorgung dünn wird. Dann hilft es, das jeweilige Gebäude zu schützen.',
  ],
  walls: [
    'Mauern und Tore',
    'Mauern werden als Umriss gebaut: mindestens vier Punkte setzen, Doppelklick bestätigt. Tore setzt du selbst auf eine bestehende Mauer, nur dort kommen Zivilisten durch. Fliegende Zombies ignorieren das alles.',
  ],
  expeditions: [
    'Expeditionen',
    'Ein Trupp aus freien Kräften und Helfern fährt ins Umland: Dorf, Depot, Forschungsstation, Absturzstelle. Dauer ein bis vier Minuten, mit Risiko-Anzeige. Unterwegs kommen Ereigniskarten mit Entscheidungen. Nach dem Ausbruch geht es nur noch per Helikopter.',
  ],
  sewer: [
    'Kanalisation',
    'Parasiten nutzen die Kanalisation, um Sperren zu umgehen. Pioniere versiegeln Kanaldeckel. Ein versiegelter Deckel bleibt zu, bis jemand ihn aufbricht.',
  ],
  spores: [
    'Sporen',
    'Pilzzombies setzen Sporen frei, die Wind und Regen verteilen. Wer in der Wolke steht, steckt sich an. Feuer, Fungizid und ABC-Abwehr räumen auf. Kälte bremst.',
  ],
  gas: [
    'Gaswolken',
    'Chemische Erreger breiten sich über Gas aus. Wind bestimmt die Richtung, Gasmasken schützen. Gasgespenster entstehen in der Wolke und sind immun dagegen.',
  ],
  contamination: [
    'Verseuchter Boden und Wasser',
    'Bakterien bleiben im Boden und im Wasser zurück. Betreten und Trinken sind riskant. Dekontamination durch Helfer und ABC-Abwehr stellt die Fläche wieder her. Das Wasserwerk zuerst sichern.',
  ],
});
