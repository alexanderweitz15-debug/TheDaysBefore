# M5c Bericht: Regimenter, drei Ressourcen, Mauerring, Jagd und Sieg "abgeschnitten"

Anlass: Vorgaben des Menschen 2026-12-03 (DECISIONS): kein RTS, Regimenter mit Halten / Suchen & Vernichten, nur Geld, Material, Personal, Mauer als Umriss mit Doppelklick, Tore manuell, Zombies jagen immer, Sieg nach 30 s Unerreichbarkeit.

## Ergebnis
| Punkt | Stand | Nachweis |
|---|---|---|
| 3 Ressourcen, Versorgung automatisch (nur Warnungen) | fertig | m4-/m5-Tests umgestellt, Ressourcenleiste im Browser |
| Regimenter kaufen, auf Gebäude/Stelle setzen, Halten / S&D, Ausbau 1-4, Auflösen | fertig | tests/m5c-regiments.test.ts, Browser |
| S&D verteilt Regimenter auf Schwärme und räumt die Stadt | fertig | m5-acceptance Ausrottung wieder aktiv |
| Mauerring >= 4 Punkte, Doppelklick, alles oder nichts | fertig | structures.test.ts (240-m-Ring), Browser: Mangel = keine Abbuchung, Hinweis |
| Tor manuell auf Mauer | fertig | Browser |
| Zombies jagen immer den nächsten erreichbaren Menschen | fertig | horde/reach Tests |
| Sieg 'stranded' (30 s niemand erreichbar, gejagt, getötet) | fertig | 4 Tests inkl. Insel hinter Wasser / nur Mauer = kein Sieg |
| Fungizid-Anlage (Strom) | fertig | fungicide.test.ts |
| Expedition schickt Regiment | fertig | research.test.ts, Fenster |
| Aufträge-UI entfernt, Tutorial L1/L2 und Kodex auf Regimenter | fertig | Harness |

## Prüfung
- pnpm check: sauber (6 alte CSS-Spezifitäts-Warnungen).
- pnpm test: 49 Dateien, 447 Tests grün, 1 todo (Hunger-Moral, Neukalibrierung).
- vite build: ok.
- Bench: medium 9,4 ms avg / 13,1 p95, outbreak 10,3 / 14,4, combat 10,6 / 15,3 (Ziel 20 ms p95). gen-medium 216 ms (+18 % ggü. Referenz) gemessen unter Last paralleler Agenten; Nachmessung ohne Last offen.

## Browser-Befunde (behoben)
- Mauerring baute bei Materialmangel stillschweigend halb und verbrauchte alles Material; Vorschau prüfte nur Geld. Jetzt alles oder nichts in der Sim, Vorschau zeigt Material und fehlenden Rohstoff, Doppelklick sendet bei Mangel nichts.
- Gebäude-Trefferfläche war nur der Grundriss; das gezeichnete Dach zählt jetzt mit (roofShift aus dem Renderer).

## Bekannte Restpunkte
- Vorschau tastet die Ringlänge ab, die Sim zählt Zellen: an der Grenze kann die Vorschau "reicht" zeigen und die Sim ablehnen (nichts wird halb gebaut).
- Ohne Pioniere bauen Mauern sehr langsam (Absicht), das UI sagt es nicht deutlich. Hinweis im Tutorial/Tooltip nachziehen (M7/M8 UI-Runde).
- m3-Kontrollarm: Köder spawnen jetzt im Horde-Tick, weil Zombies sonst die Köder vorher holen; Schwellen unverändert.
- M5-Abnahme-Durchlauf 2 (Tutorial ohne Vorwissen bis Debrief) steht noch aus.
