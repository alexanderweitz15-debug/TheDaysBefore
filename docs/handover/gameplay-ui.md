# Übergabe gameplay-ui (Stand M1, B1–B4)

## src/render
- renderer.ts: Pixi-App, Weltcontainer mit Layern (Karte, Zivilisten, Zombies, Dichte, Overlay). onSnapshot -> agents.ingest, onMap -> Karte. Beim Start sim.curr einlesen.
- camera.ts (Zoom 0,1–8) schreibt cameraView in view-state.ts; dort auch overlayMode (Signal), screenToWorld.
- palette.ts: alle Farben + Farbenblind-Musternamen (map, overlay, ui).
- layers/map-layer.ts: 256-m-Kacheln, 2 px/m, RenderTextures, max 6 ms/Frame; Zeichencode in map/.
- layers/agent-set.ts (ParticleContainer je Art, Kopie pro ID, Interpolation), agents.ts (Sprite<->Dichte mit Hysterese, Grenze aus Einstellung oder Zoom < 0,25), density.ts, overlay.ts (Flow, Dichte, Sektoren, Raster), grid.ts. dev/ = Fixture + Harness (löschbar).

## src/ui
- app.tsx (Mount, Esc, UI-Skalierung über Root-Schriftgröße, rem), palette-vars.ts, styles.css, i18n.ts, hotkeys.ts (O), ui-state.ts.
- screens/main-menu.tsx, settings/store.ts + settings-panel.tsx, hud/perf-overlay.tsx, hud/debug-panel.tsx (F10, Z), hud/overlay-status.tsx, components/icons.tsx.
- data/: render.ts, dev/debug-spawn.ts, menu.ts (BUILT_MILESTONE), i18n/de.ts (Keys) + en.ts (Record<MessageKey,string>).

## Konventionen
- Farben nur palette.ts, UI über var(--sz-*). Texte nur t(key). Neue Einstellung: zod-Schema, Default, Signal, current(), resetSettings; Version nur bei Umbenennen/Entfernen erhöhen.
- data-tutorial-id: menu-<id>, settings, settings-<opt>, perf-overlay, debug-panel, loading-city, overlay-badge.

## Offen / Schwächen
- Karte unscharf über Zoom 2, Flimmern beim Rauszoomen (keine Mipmaps). Dichte-Grenze zählt alle statt sichtbare Zombies.
- Panik-Ring, Farbenblind-Muster, Farb-Overrides, 10 Reiter, Leistungskosten-Anzeige, Hügel, Zombie-Typen-Formen fehlen.
- render importiert ui/settings/store. Debug-Taste Z kollidiert mit GDD 14 (Schutzzone).

## Fallen
- RenderTexture mit antialias/autoGenerateMipmaps blieb unter SwiftShader leer -> aus; auf echter GPU unverifiziert.
- Pixi 8.23: ParticleContainer nur position dynamisch; statische Änderung -> view.update(). renderer.render({container, target, clear}) für Kacheln. pixelLine: true = immer 1 px. Dichte via BufferImageSource, alphaMode 'premultiplied-alpha', Pixel vormultipliziert. Typed Arrays beim Tauschen explizit typisieren (ArrayBufferLike).
- Snapshot-Puffer gehen zurück an den Worker: nie Views halten.
- Preact 11 + signals: Lesen im Render reicht; useEffect mit Unsubscribe.
- Biome meckert: Zuweisung in Ausdruck, forEach mit Rückgabe, Name `fit`.

## Nachtrag M2/M3 B1
- M2: layers/zones.ts, corpses.ts, shapes.ts (Typ-Formen), agent-set.ts mit Kamera-Culling (AGENT_CULL_MARGIN_M), ui/tools/zone-tools.ts (K/Z/V, Löschen mit 4 s Rückgängig, Einstellung confirmRemoval).
- M3 B1: ui/hud/ top-bar.tsx, context-panel.tsx, command-bar.tsx, minimap.tsx, selection-box.tsx, use-poll.ts; status-hud.tsx nur noch ToolHint. ui/tools/ select-tool.ts (Auswahl, Rechtsklick-Befehle), build-tool.ts (Platzierung: Punkt Klick, Linie Ziehen, R dreht), game-keys.ts (Tasten, Gruppen Umschalt+Ziffer, requestDemolish). render/layers/selection.ts (Ringe).
- view-state.ts: selectedUnits, selectedStructure (Signale, Array ersetzen), buildArm, buildState.rotation, activeTool 'build', toolDraft (cursorX/Y, startX/Y) – reicht für Bau-Vorschau; ZonesLayer.drawPreview ignoriert 'build' noch. selectionBox, jumpCamera(x, y).
- ui-state.ts: commandTab, demolishConfirm, pendingRemoval, toolNotice. data/hud.ts: HUD-Werte. i18n-Gruppen unit.*, structure.*, stance.*, fire.*, rank.*, ctx.*, cmd.*, hud.*, tool.build.*, minimap.*.
- Layout styles.css: Leiste oben, Perf darunter (3,5rem), Minikarte + Kontextpanel rechts unten, Befehlsleiste unten Mitte, ToolHint darüber (9rem).
- Einheiten: sim.curr.units (kind = Index UNIT_TYPE_ORDER, id = UnitView.id) + sim.units für Details. Harness: structures leer, für Tests eintragen.
- Offen: Einheiten/Bauwerke/Projektile/FX zeichnen, Bau-Vorschau, AttackArea verdrahten, 1280x720 prüfen.

## Nachtrag M3 B2
- render/layers/: units.ts (taktische Symbole, ab Zoom 4 Silhouetten, Balken nach Einstellung unitBars), structures.ts + structure-geometry.ts, projectiles.ts, fx.ts + particles.ts (feste Pools), build-preview.ts (grün/rot, Live-Kosten), tracked.ts. ui/tools/attack-tool.ts (Taste G, Zivilisten-Schätzung). data/render-combat.ts.
- Einstellungen neu: unitBars, particles, screenShake, noFlashes, confirmRemoval, devTools.
- Konventionen der Sim (combat.ts): FX-param shot = rad, explosion/mineBlast = Radius; Projektil-kind 0 Geschoss, 1 Granate; Tor flag true = offen.
- Befehlsleiste einzeilig, horizontal scrollbar (1280x720 geprüft). build-tool sendet nur bei zulässiger Platzierung.
- M4 neu: SimView.mission (MissionView, src/core/types/mission.ts), SessionControl.restart(seed, size, scenario) in UiDeps.session; onMap feuert nach jedem Restart erneut -> Renderer muss neue Karte komplett neu aufbauen.

## Nachtrag M4 B1/B2
- data/scenarios/ (schema.ts zod, rheinstadt.ts, hafenstadt.ts, index.ts mit FREE_MODE, Hinweis-Schwelle, Wertungsfaktor), data/hud-economy.ts. BUILT_MILESTONE = 4, Szenario freigeschaltet.
- ui/session.ts (startScenario, restartMission, toMainMenu, finishLoading), ui-state: sidePanel, briefingOpen, activeScenario, loadingState, openWarning. screens/briefing.tsx (Vorschau via core/map-preview requestMap, gemalt in briefing.tsx), loading.tsx (Schritte aus mapBake in view-state + sim.mission), main-menu mit Pausenabschnitt.
- hud/: resource-bar (Ebenen ok/warn/crit, Marker "!"/"!!"), phase-indicator (Countdown, Ausbruch auslösen mit Bestätigung, Moral), warning-markers (DOM-Marker per rAF aus cameraView). windows/: side-panel + economy/population/decrees. Taste P: Bevölkerung -> Erlasse -> zu. Wirtschaft nur per Befehlsleiste.
- Umwidmen: Wirtschaftsfenster offen + Klick auf Stadtgebäude (select-tool) -> repurposeTarget; render/layers/economy-marks.ts zeichnet Umrisse (Engpass rot + Kreuz).
- Browser-Test: /tmp-Skript per CDP (google-chrome --remote-debugging-port, Node-WebSocket); kein Playwright installiert. Viewport headless nur ca. 1280x520.
- Offen: Warnzeichen-Marker und Umwidmen nicht live getestet (keine Warnungen/Gebäude im Testlauf sichtbar); Power-Semantik (amount<0 = rot) geraten; main.ts hat Seed doppelt (FREE_MODE).

## Nachtrag M5 B1/B2
- Neu: data/game.ts, scenarios/kaltenbach.ts, scenarios/skirmish.ts, data/tutorial/ (Lektion 1 + 2, unlosable), ui/saves.ts, ui/game-flow.ts, ui/command-tap.ts, ui/audio/audio.ts, ui/tutorial/ (Controller, Overlay, Fortschritt), ui/hud/objectives.tsx, ui/screens/ (Pausenmenü, Speicherstände, Auswertung/debrief.tsx mit KEYS_COMPLETE), ui/settings/key-bindings.tsx. Settings-Store generisch, Panel mit 5 Reitern (Spiel, Grafik, Audio, Steuerung, Oberfläche).
- Feste Keys aus core outcome.ts (score.*, moment.*, cause.*). K/Z/V/P frei belegbar (toolCorridor, toolSafeZone, toolRally, population).
- Offen: Autopause nur beim Phasenwechsel; Musik/Funk-Regler, Tag-Länge, Bot-Bericht, Kodex in der Auswertung fehlen (spätere Meilensteine).

## Nachtrag M5 Abnahme-Fixes
- Tutorial-Marker: ui-Id mit Bindestrich am Ende = Präfix-Match (z. B. order-stance-); Marker { none: true } für Schritte ohne Element.
- hud/pause-banner.tsx zeigt die Pause (Quelle sim.stats.speed; Core sendet seit dem Fix auch in der Pause einen Snapshot nach SetGameSpeed).
- Autopause über settings.autopause (localStorage sperrzone.settings, JSON).
- order-tool.armOrder: Standardstärke ORDER_DEFAULT_SHARE (0,5, aufgerundet) je Typ in der Reserve; OrderList rückt bei offenem Seitenfenster nach rechts (.sz-orders--shifted).
- Linien-Bauwerke: Senden bei mindestens einem freien Sample, Vorschau-Kosten nur freie Teilstücke; i18n tool.build.lineBlocked, linePartial, lineShort, hud.paused.
- Offen: Budget-Trend (SHOW_BUDGET_TREND=false, braucht Einkommen ohne Einmalkäufe von der Sim), Hinweisfeld verdeckt Kartenmitte.

## Nachtrag M6 B1/B2
- Render: data/render.ts ZOMBIE_LOOK für alle 19 Typen (Form, Größe, Familie; Tiere nehmen die Missionsfamilie aus activeScenario), shapes.ts neue Formen + Leichen-Muster je Familie (Muster-Modus), AgentSet.setTint, DensitySprite.setColor, layers/manholes.ts (Kanaldeckel, Tunnel bei aktivem Werkzeug), ui/tools/manhole-tool.ts (sealManhole, Zustand nur lokal in manholeState.requested). Großtypen haben höheres Pixel-Limit.
- UI: hud/mutations.tsx (Druckbalken nur mit Forschung PRESSURE_BAR_RESEARCH in data/hud.ts), windows/research-window.tsx, expedition-window.tsx (+ ExpeditionCards, nicht blockierend), screens/codex.tsx (Menü + Pause, ui-state codexOpen/Rubrik/Eintrag), components/shape-svg.tsx. Tasten R/E (KEY_ACTIONS). BUILT_MILESTONE = 6.
- Daten: data/codex.ts (Eintrags-IDs = Vertrag mit sim: Familie, ZombieType, UnitTypeId, MutationId, Mechanik), i18n codex-de/en.ts (typisiert über codexTexts), m6-de/en.ts, research-ui.ts (Zweig je Forschungs-ID, Umland-Ziele mit Kartenposition), 4 Szenarien quellbach, moorfeld, kanalgrund, rotenfels.
- Harness: ?types=1 (alle Typen), ?mission=1 (Fake-Mission mit Forschung/Expedition/Mutation/Kodex).
- Offen: Umwelt-Overlays (Sporen, Boden/Wasser, Gas) brauchen Felder von der Sim; Kanaldeckel-Zustand (versiegelt) fehlt im View; Forschung zeigt Kosten/Dauer/Voraussetzung nicht (nicht im View); Zweig und Texte nur für genomeSequencing, Rest über tryT mit Roh-Key.

## Nachtrag M5c B
- Ressourcen: RESOURCE_ORDER = money/material/personnel, SUPPLY_ORDER mit SUPPLY_WARN 0,8 / SUPPLY_CRIT 0,4 in data/hud-economy.ts; resource-bar.tsx 3 Blöcke + Warnsymbole aus MissionView.supply. In Missionen Geld aus mission.resources.money lesen (counters.budget nur Freimodus).
- Regimenter: data/hud-regiments.ts; hud/regiment-cards, regiment-dialog, regiment-list; tools/regiment-tool.ts (arm, checkPlacement, buildingRoom). regimentDraft/placeHover in view-state, disbandConfirm/regimentsCollapsed in ui-state. Karte layers/regiments.ts (Linienstil je Status). post.buildingId < 0 = freie Stelle; Ausbau von Stufe L kostet cost[L].
- Entfernt: Aufträge, Reserve-Anzeige, order-*-Dateien, hud-orders.ts. commandTab: regiments/defense/civil.
- Mauer: Umriss per Klick (isPerimeter, PERIMETER_* in data/hud.ts), Doppelklick sendet PlaceWallPerimeter; Tor: nearestWall in build-preview.ts, PlaceStructure 'gate'.
- i18n m5c-de/en.ts; Harness ?regs=1, ?tool=regiment.
- Tutorial-IDs: cmd-tab-regiments, cmd-regiment-<typ>, regiment-list, regiment-<id>, regiment-mode-<id>, regiment-upgrade-<id>, regiment-disband-<id>, regiment-dialog, regiment-draft-*, hud-res-*, hud-supply-*, cmd-structure-wall/barricade/gate, tool-hint.
- Offen: Expeditionen schicken jetzt ein Regiment (LaunchExpedition { targetId, regimentId }); Mauer-Kostenschätzung mit Sim abgleichen.

## Nachtrag M5c B
- Ressourcen: RESOURCE_ORDER = money/material/personnel, SUPPLY_ORDER mit SUPPLY_WARN 0,8 / SUPPLY_CRIT 0,4 in data/hud-economy.ts; resource-bar.tsx 3 Blöcke + Warnsymbole aus MissionView.supply. In Missionen Geld aus mission.resources.money lesen (counters.budget nur Freimodus).
- Regimenter: data/hud-regiments.ts; hud/regiment-cards, regiment-dialog, regiment-list; tools/regiment-tool.ts (arm, checkPlacement, buildingRoom). regimentDraft/placeHover in view-state, disbandConfirm/regimentsCollapsed in ui-state. Karte layers/regiments.ts (Linienstil je Status). post.buildingId < 0 = freie Stelle; Ausbau von Stufe L kostet cost[L].
- Entfernt: Aufträge, Reserve-Anzeige, order-*-Dateien, hud-orders.ts. commandTab: regiments/defense/civil.
- Mauer: Umriss per Klick (isPerimeter, PERIMETER_* in data/hud.ts), Doppelklick sendet PlaceWallPerimeter; Tor: nearestWall in build-preview.ts, PlaceStructure 'gate'.
- i18n m5c-de/en.ts; Harness ?regs=1, ?tool=regiment.
- Tutorial-IDs: cmd-tab-regiments, cmd-regiment-<typ>, regiment-list, regiment-<id>, regiment-mode-<id>, regiment-upgrade-<id>, regiment-disband-<id>, regiment-dialog, regiment-draft-*, hud-res-*, hud-supply-*, cmd-structure-wall/barricade/gate, tool-hint.
- Offen: Expeditionen schicken jetzt ein Regiment (LaunchExpedition { targetId, regimentId }); Mauer-Kostenschätzung mit Sim abgleichen.

## Nachtrag M7-B
- Render: layers/lighting.ts (Nachtschicht im Niedrigaufloesungs-RenderTexture, Lichter per erase aus Feld 'light', Feuerzellen und lightFlashes), weather.ts (Regen, Schnee, Sturm, Nebel, Hitze-Displacement nur voll, Gewitterblitze), fire.ts (Glut- und Rauchtextur aus den Feldern, Flammen, Rauchwolken, Gebaeudezustaende), thermal.ts (+ AgentsLayer.setThermal, Heat je Erreger in data/render-atmosphere.ts THERMAL_HEAT), mood.ts (Vignette nach Moral), soft-textures.ts. Alle Werte in data/render-atmosphere.ts, Farben in palette.atmo.
- Schnittstellen fuer den Hauptagenten: (1) view-state.setAtmosphereField('fire'|'smoke'|'light', grid) muss von der Sim-Anbindung gerufen werden; SimView hat nur ein debugField, es fehlt ein Weg, alle drei Felder zu beziehen (Vorschlag: SimView.onAtmosphere). (2) view-state.setBuildingStates(Map<buildingIndex,'damaged'|'burning'|'ruin'>) sobald die Sim Zustaende liefert; 'burning' wird sonst aus dem Feuerfeld abgeleitet.
- UI: hud/environment.tsx (Topbar: Wetter, Uhrzeit, Wind, Vorhersage), hud/radio-log.tsx (neueste unten, Prioritaet als Marke !!/!/- plus palette-Farbe, Klick springt zur Meldung), ui/radio-text.ts (radioText(msg, preset) mit Rueckfall sober, sonst Key), Taste T (KEY_ACTIONS thermal, thermalView, ThermalBadge), Einstellungen: tonePreset (Reiter Spiel), lighting, weatherFx, fireSmoke, vignette (Grafik; Presets Niedrig/Mittel/Hoch setzen sie mit). Standard "Mittel" = Licht einfach, Wetter reduziert, Feuer einfach, Vignette an. Blitze: bestehendes noFlashes plus reducedMotion, Zittern: screenShake plus reducedMotion.
- i18n m7-de/en.ts. Radio-Texte (radio.<event>.<preset>.<n>) fehlen bis radio-de/en.ts vom Helfer da sind; dort muss ein Objekt exportiert und in de.ts/en.ts gespreadet werden (hasKey liest nur de). Nummerierung 0 oder 1 wird erkannt.
- Harness: ?weather=rain|fog|snow|storm|heat|thunderstorm &daylight=0..1 &intensity &wind &dir &morale &fire=1 &lights=1 &states=1 &thermal=1 &grid=0.
- Offen: Gewittereinschlag-Licht, Wasserglanz nur als Wellenringe (voll), Hitzeflimmern nur im vollen Wetterlevel, Forschungssperre Waermebild, Ton-Preset-Wahl im Briefing, Epochen-Skin.
