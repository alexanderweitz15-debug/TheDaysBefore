# Plan M5d: Gewinnbarkeit ohne Vorwissen (Nacharbeit M5-Abnahme)

Anlass: Durchlauf 3 (docs/progress/M5.md) – L1, L2 und Quellbach sind ohne Vorwissen nicht gewinnbar. GDD 17 M5: "Jemand ohne Erklärung kann nach dem Tutorial eine Mission spielen, gewinnen oder verlieren."

## Abnahme
- Headless-Neulings-Bot (nur Befehle, die das Tutorial lehrt: Regimenter kaufen/platzieren, Halten/S&D, Mauerring, Tor, Schutzzone; keine Wirtschafts-Optimierung) gewinnt L1, L2 und Quellbach (normal) mit Startmitteln auf 2 Seeds. Ein Nichtstun-Bot verliert Quellbach.
- Versorgung ist zu Missionsbeginn nicht 0 %: HQ liefert Grundversorgung (Daten), Wirtschaftsgebäude erhöhen sie.
- Lektionstexte stimmen mit der Mechanik (Schutzzonen-Kapazität aus Gebäudefläche, Versorgung).
- Pausenmenü immer bedienbar; Speicherliste zeigt Szenarionamen; kein "Alles erledigt" nach Scheitern.
- Danach Durchlauf 4 (qa-review) über die UI.

## Pakete
| Paket | Agent | Inhalt |
|---|---|---|
| A Gewinnbarkeit | sim-engine | Neulings-Bot als Test, HQ-Grundversorgung, Lektions-/Szenariowerte (Ausnahme: darf src/data/scenarios/ und tutorial-Szenariodaten ändern) |
| B UI | gameplay-ui (Sonnet) | z-index Pausenmenü, Speicherliste, Lektionsende, Esc/Pause-Schritt, Kapazitätstext |
| C Durchlauf 4 | qa-review | UI-Durchlauf nach A+B |
