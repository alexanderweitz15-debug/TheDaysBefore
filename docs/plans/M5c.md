# Plan M5c: Regimenter (Halten / Suchen & Vernichten) und drei Ressourcen

Anlass: Vorgabe des Menschen 2026-12-03 (DECISIONS). Vorbild Zombies Aren't Real: Garnisonen in Gebäuden mit Stufen, Befehl nur Halten oder Seek & Destroy, ein Budget. Rückeroberungs-Modus folgt in M8.

## Ziel
- Ressourcen nur noch Geld, Material, Personal. Munition, Treibstoff, Nahrung, Strom, Medizin, Forschung laufen automatisch (MissionView.supply 0..1 nur als Warnung).
- Regimenter: kaufen (Geld + Material + Personal), auf Gebäude oder Stelle setzen, Befehl Halten oder Suchen & Vernichten umschalten, Stufe 1–4 ausbauen, auflösen. Regimenter handeln autonom (Zielwahl, Nachfüllen, Ersatz aus eigener Stärke).
- UI ohne Linien-/Zonen-/Gebäude-Aufträge; Tutorial auf Regimenter.

## Schnittstellen und Daten (Hauptagent, fertig)
- ResourceId = money | material | personnel; SupplyId; RegimentTypeId, RegimentMode, RegimentTarget; Befehle PlaceRegiment, SetRegimentMode, UpgradeRegiment, DisbandRegiment.
- src/core/types/regiments.ts (RegimentView); MissionView.supply, regiments.
- src/data/regiments.ts (Zusammensetzung je Stufe, Kosten, Garnison ja/nein, Jagdradius).

## Pakete
| Paket | Agent | Inhalt |
|---|---|---|
| A Sim | sim-engine (Opus) | Wirtschaft auf 3 Ressourcen + automatische Versorgung; Personal aus Bevölkerung; Regimenter auf dem Auftrags-Unterbau (Halten = Gebäude/Stelle halten, Suchen & Vernichten = Garnison verlässt Gebäude und jagt im Radius bzw. stadtweit); offene M6-Kernpunkte (fungicide, FX fire, SewerView.infested) |
| B UI | gameplay-ui (Sonnet) | Ressourcenleiste 3 + Versorgungswarnungen, Regiment-Kauf (Karten mit Kosten), Platzieren per Klick, Regimentsliste mit Halten/S&D, Ausbau, Auflösen, Darstellung der Posten; Auftragswerkzeuge entfernen |
| H1 Inhalte | gameplay-ui-Helfer (Sonnet) | Szenarien (startResources), Tutorial L1/L2, Kodex/i18n auf Regimenter und 3 Ressourcen |
| H2 Tests | qa-review-Helfer (Sonnet) | fake-world, bestehende Tests auf neue Ressourcen/Regimenter umstellen, neue Abnahmetests |
