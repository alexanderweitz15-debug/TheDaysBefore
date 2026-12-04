# Verbesserungsvorschläge zum GDD

Format: Datum | Abschnitt | Vorschlag | Grund

- 2026-11-26 | 1a / CLAUDE.md | Index-Befehl auf `grep -n "^## [0-9]" docs/GAME_DESIGN.md` ändern. | Die im GDD eingebettete CLAUDE.md enthält selbst `## `-Zeilen, die im Index als Scheinkapitel auftauchen.
- 2026-11-26 | 1a | Testbesitz klären: sim-engine soll Tests schreiben, darf aber nicht in `tests/`. Vorschlag: Unit-Tests co-located (`src/sim/**/*.test.ts`), so wie in DECISIONS umgesetzt.
- 2026-11-26 | 9 | „Vier Epochen mit insgesamt zwölf Fraktionen“: Die Tabelle enthält 13 Zeilen (NATO doppelt, Kalter Krieg und Gegenwart). Entweder „13 Fraktionen“ schreiben oder NATO als eine Fraktion mit zwei Epochen-Varianten führen.
- 2026-11-26 | 1a | Effort je Agent lässt sich für den Hauptagenten nicht aus der Session heraus umstellen (xhigh bei M0/M1). Das muss der Mensch beim Start der Session wählen.
- 2026-11-26 | 5 | Widerspruch: Funkabdeckung ist „weiße Kreise“, aber „Zivilisten sind immer weiß … kein anderes Element darf diese Farbe nutzen“. Vorschlag: Funkabdeckung in hellem Grau oder Blassgelb, oder ausdrücklich als Ausnahme (nur Umriss, 20 % Deckkraft) freigeben.
- 2026-11-26 | 8 | Viral-Inkubation 45–90 s ist ohne Kampfsystem zu langsam, um eine Stadt zu überrollen. Vorschlag: im Balancing (M4/M5) prüfen und ggf. GDD-Startwerte anpassen.
- 2026-11-27 | 14 Interaktion | Auf Wunsch des Menschen umgesetzt (siehe DECISIONS): Abschnitt "Auswahl" und "Befehle" durch ein Auftragssystem ersetzen: Reserve am HQ, Aufträge Linie verteidigen, Zone halten, Gebäude besetzen, Feuerunterstützung; Auftragsstärke und Haltung je Auftrag; Ersatz aus der Reserve. Tastenbelegung 0–9 (Gruppen) entfällt bzw. wird zu Auftrags-Schnellwahl.
- 2026-12-03 | 6, 9, 12, 14 | Vom Menschen beschlossen (DECISIONS 2026-12-03): Ressourcen auf Geld/Material/Personal reduzieren (GDD 6 Ressourcen-Tabelle), Einheiten als Regimenter mit Halten/Suchen & Vernichten und Stufen 1–4 (GDD 9, 14), neuer Modus Rückeroberung (GDD 12). Bitte GDD bei Gelegenheit anpassen.
- 2026-12-04 | 8, 9 | Aus der Konter-Balance (M6): ABC-Abwehr bekommt eine Sprühwaffe (Reichweite 18 m) gegen bakterielle Kontamination; Scharfschützen dps 80; Mörser mit Nahverteidigung und Mindestabstand-Schutz für Zivilisten ("Massenschutz"); Pilz-Leichen werden mit 80 % zu Fruchtkörpern, Brand verbrennt sie. Bitte GDD-Tabellen nachziehen.
