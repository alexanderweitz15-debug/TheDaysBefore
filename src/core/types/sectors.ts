// Sectors, retreat, radio network, evacuation and the reconquest mode (GDD 7 Funk, 10 Rückzug/Evakuierung,
// decision 2026-12-03 Rückeroberung). Wired into MissionView when M8 starts.

export const SECTOR_STATES = [
  'safe',
  'threatened',
  'contested',
  'overrun',
  'abandoned',
  'reclaimed',
] as const;
export type SectorState = (typeof SECTOR_STATES)[number];

export interface SectorView {
  id: number;
  ring: 'inner' | 'middle' | 'outer';
  state: SectorState;
  zombies: number;
  civilians: number;
  regiments: number;
  /** Radio coverage 0..1 of the sector (GDD 7: without coverage orders are delayed or lost). */
  radio: number;
  /** Economy output share of the city in this sector (lost when abandoned). */
  economyShare: number;
}

export interface RadioNodeView {
  id: number;
  kind: 'hq' | 'backupHq' | 'mast' | 'vehicle' | 'fieldPhone';
  x: number;
  y: number;
  rangeM: number;
  powered: boolean;
  destroyed: boolean;
}

export const EVAC_ROUTE_KINDS = ['rail', 'road', 'harbor', 'helicopter', 'airport'] as const;
export type EvacRouteKind = (typeof EVAC_ROUTE_KINDS)[number];

export interface EvacuationRouteView {
  id: number;
  kind: EvacRouteKind;
  /** Rally point near the departure point. */
  x: number;
  y: number;
  open: boolean;
  /** Seconds until the next transport; capacity per transport (GDD 10 table). */
  nextDepartureS: number;
  capacity: number;
  /** Checkpoint present: incubating people are filtered out (GDD 10). */
  checkpoint: boolean;
  evacuated: number;
  /** Incubating people that slipped through (scoring and campaign consequences). */
  infectedEvacuated: number;
}

/** Reconquest mode (decision 2026-12-03): the city starts mostly lost; sectors are won back one by one. */
export interface ReconquestView {
  /** Sector ids reclaimed in this and earlier sessions (persistent per city). */
  reclaimed: number[];
  /** Sector currently being retaken and its progress 0..1 (zombie share cleared). */
  target: number | null;
  progress: number;
  /** Rewards granted on reclaim: resources and returning people. */
  lastReward: { money: number; material: number; personnel: number; civilians: number } | null;
}
