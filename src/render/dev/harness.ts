// Dev harness: renders the fixture city with a fake SimView. Open /src/render/dev/harness.html with `pnpm dev`.
import type { Command } from '../../core/commands';
import type { SimView } from '../../core/types/app';
import type { StructureView, UnitView } from '../../core/types/combat';
import type { EnvironmentView, RadioMessage, WeatherKind } from '../../core/types/environment';
import type { CityMapData } from '../../core/types/map';
import type { MissionView, ScenarioDef } from '../../core/types/mission';
import { writeSnapshotHeader } from '../../core/types/snapshot';
import type { ZoneView } from '../../core/types/zones';
import { ZOMBIE_TYPES } from '../../core/types/zones';
import { mountUi } from '../../ui/app';
import { activeScenario, commandTab, menuVisible } from '../../ui/ui-state';
import { createRenderer } from '../renderer';
import {
  activeTool,
  buildArm,
  jumpCamera,
  regimentDraft,
  selectedStructure,
  setAtmosphereField,
  setBuildingStates,
  thermalView,
  toolDraft,
} from '../view-state';
import { fixtureMap } from './fixture-map';

/** ?daylight=0..1 &weather=rain &intensity=0.8 &wind=6 &dir=0.5 &morale=30: environment for the atmosphere layers. */
function fakeEnvironment(): EnvironmentView {
  const q = new URLSearchParams(location.search);
  const weather = (q.get('weather') ?? 'clear') as WeatherKind;
  const daylight = Number(q.get('daylight') ?? 1);
  return {
    dayPhase: daylight < 0.5 ? 0.02 : 0.5,
    daylight,
    weather,
    intensity: Number(q.get('intensity') ?? 0.8),
    wind: { dirRad: Number(q.get('dir') ?? 0.4), speedMps: Number(q.get('wind') ?? 5) },
    forecast: [
      { atDayPhase: 0.6, weather: 'rain', confidence: 0.9 },
      { atDayPhase: 0.7, weather: 'fog', confidence: 0.6 },
    ],
    gridPowered: q.get('grid') !== '0',
  };
}
const fakeRadio = (): RadioMessage[] => [
  { tick: 200, key: 'outbreak', priority: 'critical', sector: 4, x: 900, y: 500, params: {} },
  { tick: 640, key: 'wallBreached', priority: 'warning', sector: 4, x: 950, y: 560, params: {} },
  { tick: 1100, key: 'ammoLow', priority: 'info', sector: 2, x: 700, y: 600, params: {} },
  { tick: 1500, key: 'sectorLost', priority: 'critical', sector: 3, x: 800, y: 700, params: {} },
];
const res = (amount: number) => ({ amount, capacity: 9999, perMin: 0 });
/** ?mission=1: a mission view with research, expeditions, mutation and codex data for the M6 windows. */
function fakeMission(): MissionView {
  return {
    phase: 'farm',
    countdownTicks: 3000,
    classicStart: false,
    outbreakPressure: 0.2,
    resources: {
      money: res(4000),
      material: res(300),
      personnel: res(40),
    },
    supply: { ammo: 0.9, fuel: 0.6, food: 0.3, power: 1, medicine: 1, research: 1 },
    regiments: [],
    buildings: [],
    population: { total: 1000, workers: 300, conscripts: 100, helpers: 100, free: 500 },
    morale: Number(new URLSearchParams(location.search).get('morale') ?? 70),
    moraleFactors: [],
    activeDecrees: [],
    warnings: [],
    objectives: [],
    score: { lines: [], multiplier: 1, total: 0, medal: 'none' },
    outcome: null,
    research: {
      projects: [
        {
          id: 'genomeSequencing',
          branch: 'pathogen',
          cost: 40,
          durationS: 90,
          requires: [],
          needsSample: null,
          state: 'done',
          progress: 1,
        },
        {
          id: 'fireAmmo',
          branch: 'pathogen',
          cost: 40,
          durationS: 90,
          requires: [],
          needsSample: null,
          state: 'running',
          progress: 0.4,
        },
        {
          id: 'vaccineAnalysis',
          branch: 'pathogen',
          cost: 40,
          durationS: 90,
          requires: [],
          needsSample: null,
          state: 'available',
          progress: 0,
        },
        {
          id: 'wallUpgrade',
          branch: 'pathogen',
          cost: 40,
          durationS: 90,
          requires: [],
          needsSample: null,
          state: 'locked',
          progress: 0,
        },
      ],
      queue: ['vaccineAnalysis'],
      samples: { fungal: 3, viral: 1 },
      vaccineStage: 1,
      vaccineEfficacy: 0.7,
      vaccinatedShare: 0.15,
    },
    expeditions: [
      {
        id: 1,
        targetId: 'village',
        regimentId: 1,
        progress: 0.5,
        status: 'event',
        risk: 0.4,
        card: { key: 'card.church', choices: ['card.church.again', 'card.church.leave'] },
        result: null,
      },
    ],
    mutation: {
      active: [{ id: 'keratinized', tick: 100 }],
      pressure: {
        keratinized: 1,
        fireSkin: 0.8,
        pressureProof: 0.3,
        filterLung: 0,
        insulated: 0,
        mineSense: 0,
        climber: 0,
        swarmSense: 0,
      },
      exposure: {
        smallArms: 0.6,
        heavyArms: 0,
        explosive: 0.1,
        fire: 0.3,
        gas: 0,
        electric: 0,
        melee: 0,
        crush: 0,
      },
      maxActive: 3,
    },
    expeditionTargets: [
      { id: 'village', x: 0.2, y: 0.3, durationS: 120, risk: 0.3, cost: {}, available: true },
    ],
    sewer: { sealed: [1], sealing: [2], infested: [] },
    codex: { unlocked: ['sporeCarrier', 'fungal'] },
    environment: fakeEnvironment(),
    radio: fakeRadio(),
  };
}

const map = fixtureMap(250);
const w = map.widthCells * map.cellSizeM;
const q = new URLSearchParams(location.search);
const zc = Number(q.get('z') ?? 3000);
const cc = 800;
const buf = new ArrayBuffer(16 * 4 + (zc + cc + 400 + 8 + 12 + 9) * 13 + 8 * 16 + 64);
const snap = writeSnapshotHeader(
  buf,
  1,
  w,
  w,
  { zombies: zc, civilians: cc, corpses: 400, units: 9, projectiles: 12 },
  8,
);
for (let i = 0; i < zc; i++) {
  snap.zombies.ids[i] = i;
  snap.zombies.pos[i * 2] = 200 + ((i * 37) % 600);
  snap.zombies.pos[i * 2 + 1] = 200 + ((i * 91) % 500);
}
for (let i = 0; i < cc; i++) {
  snap.civilians.ids[i] = i;
  snap.civilians.pos[i * 2] = 600 + ((i * 53) % 700);
  snap.civilians.pos[i * 2 + 1] = 500 + ((i * 17) % 400);
}
for (let i = 0; i < zc; i++)
  snap.zombies.kind[i] = i % 50 === 0 ? 1 : i % 97 === 0 ? 2 : i % 400 === 0 ? 3 : 0;
snap.zombies.kind[0] = 4;
// ?types=1 shows every zombie type and corpse family side by side.
if (q.get('types')) for (let i = 0; i < zc; i++) snap.zombies.kind[i] = i % ZOMBIE_TYPES.length;
for (let i = 0; i < cc; i++) snap.civilians.kind[i] = i % 9 === 0 ? 3 : i % 13 === 0 ? 6 : 1;
for (let i = 0; i < 400; i++) {
  snap.corpses.ids[i] = i;
  snap.corpses.pos[i * 2] = 650 + ((i * 41) % 500);
  snap.corpses.pos[i * 2 + 1] = 520 + ((i * 29) % 300);
  snap.corpses.kind[i] = q.get('types') ? i % 6 : 0;
}
const unitTypes = [
  'infantry',
  'mgTeam',
  'sniperTeam',
  'mortar',
  'engineers',
  'riotPolice',
  'medics',
  'incendiary',
  'cbrn',
] as const;
for (let i = 0; i < 9; i++) {
  snap.units.ids[i] = i;
  snap.units.pos[i * 2] = 900 + i * 10;
  snap.units.pos[i * 2 + 1] = 500;
  snap.units.kind[i] = i;
}
const units: UnitView[] = unitTypes.map((type, i) => ({
  id: i,
  type,
  members: [8, 6, 2, 3, 4, 6, 2, 3, 4][i] as number,
  hp: [1, 0.6, 0.2, 0.08, 1, 0.9, 1, 1, 1][i] as number,
  ammo: [0.9, 0.4, 1, 0.2, 1, 1, 1, 0.7, 1][i] as number,
  stance: 'hold',
  fireMode: 'free',
  target: i === 1 ? [960, 500] : null,
  morale: 0.8,
  rank: (i % 3) as 0 | 1 | 2,
}));
// Projectiles: bullets flying east, one shell.
for (let i = 0; i < 12; i++) {
  snap.projectiles.ids[i] = i;
  snap.projectiles.pos[i * 2] = 910 + i * 3;
  snap.projectiles.pos[i * 2 + 1] = 495 + (i % 4);
  snap.projectiles.kind[i] = i === 11 ? 1 : 0;
}
const mk = (
  id: number,
  kind: StructureView['kind'],
  shape: number[],
  o: Partial<StructureView> = {},
): StructureView => ({
  id,
  kind,
  shape,
  rotation: 0,
  hp: 800,
  maxHp: 800,
  state: 'done',
  progress: 1,
  flag: false,
  ...o,
});
const structures: StructureView[] = [
  mk(1, 'wall', [850, 560, 960, 560]),
  mk(2, 'wall', [850, 575, 960, 575], { hp: 300 }),
  mk(3, 'wall', [850, 590, 960, 590], { hp: 60 }),
  mk(4, 'wall', [850, 605, 960, 605], { state: 'building', progress: 0.5, hp: 400 }),
  mk(5, 'wall', [850, 620, 960, 620], { state: 'destroyed', hp: 0 }),
  mk(6, 'barricade', [700, 660, 780, 675], { maxHp: 150, hp: 150 }),
  mk(7, 'wire', [700, 690, 780, 700], { maxHp: 60, hp: 60 }),
  mk(8, 'gate', [810, 660], { flag: false, maxHp: 1200, hp: 1200 }),
  mk(9, 'gate', [810, 685], { flag: true, maxHp: 1200, hp: 1200 }),
  mk(10, 'mines', [860, 690], { maxHp: 1, hp: 1 }),
  mk(11, 'charge', [900, 660], { flag: true, maxHp: 50, hp: 50 }),
  mk(12, 'watchtower', [900, 700], { maxHp: 400, hp: 400 }),
  mk(13, 'depot', [945, 690], { maxHp: 600, hp: 450 }),
  mk(14, 'watchtower', [945, 740], { state: 'destroyed', hp: 0, maxHp: 400 }),
];
const zones: ZoneView[] = [
  { id: 1, kind: 'safeZone', shape: [700, 600, 900, 760], capacity: 200, occupants: 64, breached: false },
  { id: 2, kind: 'safeZone', shape: [1000, 600, 1150, 700], capacity: 100, occupants: 12, breached: true },
  {
    id: 3,
    kind: 'corridor',
    shape: [400, 700, 600, 700, 700, 800],
    capacity: 0,
    occupants: 0,
    breached: false,
  },
  { id: 4, kind: 'rallyPoint', shape: [1200, 900], capacity: 80, occupants: 5, breached: false },
];
const listeners: ((s: typeof snap) => void)[] = [];
const sim: SimView = {
  orders: [],
  reserve: { idle: { infantry: 2, sniperTeam: 1 }, returning: 0 },
  garrisons: [],
  prev: null,
  curr: snap,
  alpha: () => 1,
  stats: {
    tick: 1,
    speed: 1,
    ticksPerSecond: 20,
    tickMsAvg: 1,
    tickMsMax: 2,
    zombies: zc,
    civilians: cc,
    worldGenMs: 42,
    corpses: 400,
    counters: {
      sheltered: 76,
      incubating: 3,
      civiliansDead: 12,
      zombiesKilled: 0,
      outbreakTick: 10,
      collateralKills: 1,
      soldiersLost: 2,
      budget: 1000,
    },
  },
  units,
  structures,
  onStructures: (cb) => {
    cb(structures);
    return () => undefined;
  },
  zones,
  onZones: (cb) => {
    cb(zones);
    return () => undefined;
  },
  onSnapshot: (cb) => {
    listeners.push(cb);
    return () => undefined;
  },
  map,
  onMap: (cb: (m: CityMapData) => void) => {
    cb(map);
    return () => undefined;
  },
  debugField: null,
  requestDebugField: () => undefined,
  mission: q.has('mission') || q.has('regs') || q.has('weather') || q.has('daylight') ? fakeMission() : null,
  debrief: null,
  onDebrief: () => () => undefined,
};
const renderer = await createRenderer(document.getElementById('map') as HTMLElement, sim);
mountUi(document.getElementById('ui') as HTMLElement, {
  sim,
  commands: {
    submit: (cmd) => {
      const c = cmd as Extract<
        Command,
        { type: 'PlaceRegiment' | 'SetRegimentMode' | 'UpgradeRegiment' | 'DisbandRegiment' }
      >;
      // Harness: regiment commands change the fake mission so the UI can be exercised.
      const regs = sim.mission?.regiments;
      if (!regs) return;
      if (c.type === 'PlaceRegiment') {
        const t = c.payload.target;
        regs.push({
          id: regs.length + 1,
          type: c.payload.regimentType,
          level: 1,
          mode: c.payload.mode,
          post:
            'buildingId' in t ? { buildingId: t.buildingId, x: 0, y: 0 } : { buildingId: -1, x: t.x, y: t.y },
          unitIds: [],
          strength: 1,
          status: c.payload.mode === 'hold' ? 'holding' : 'hunting',
          kills: 0,
        });
      } else if (c.type === 'SetRegimentMode') {
        const r = regs.find((x) => x.id === c.payload.regimentId);
        if (r) {
          r.mode = c.payload.mode;
          r.status = r.mode === 'hold' ? 'holding' : 'hunting';
        }
      } else if (c.type === 'UpgradeRegiment') {
        const r = regs.find((x) => x.id === c.payload.regimentId);
        if (r) r.level = Math.min(4, r.level + 1);
      } else if (c.type === 'DisbandRegiment') {
        const i = regs.findIndex((x) => x.id === c.payload.regimentId);
        if (i >= 0) regs.splice(i, 1);
      }
    },
  },
  session: {
    restart: () => undefined,
    save: () => Promise.reject(new Error('harness')),
    load: () => undefined,
    replay: () => Promise.reject(new Error('harness')),
    verifyReplay: () => Promise.reject(new Error('harness')),
  },
  renderer,
});

menuVisible.value = false;
if (q.has('hud')) activeScenario.value = {} as ScenarioDef;
if (q.has('tab')) commandTab.value = q.get('tab') as 'regiments';
// Scenario from the URL: ?zoom=4&cx=920&cy=520&sel=13&tool=attack|wall|mine&fx=1
const zoom = Number(q.get('zoom') ?? 0);
if (zoom > 0) jumpCamera(Number(q.get('cx') ?? 920), Number(q.get('cy') ?? 520), zoom);
if (q.has('sel')) selectedStructure.value = Number(q.get('sel'));
const tool = q.get('tool');
if (tool === 'regiment') {
  regimentDraft.value = { type: 'garrison', mode: 'seekDestroy' };
  activeTool.value = 'placeRegiment';
} else if (tool === 'attack') {
  activeTool.value = 'attackArea';
  toolDraft.cursorX = 960;
  toolDraft.cursorY = 560;
} else if (tool === 'wall' || tool === 'mine') {
  activeTool.value = 'build';
  buildArm.value = { kind: 'structure', structure: tool === 'wall' ? 'wall' : 'mines' };
  toolDraft.startX = tool === 'wall' ? 850 : Number.NaN;
  toolDraft.startY = 650;
  toolDraft.cursorX = tool === 'wall' ? 950 : 900;
  toolDraft.cursorY = tool === 'wall' ? 660 : 650;
}
// Effects: a burst of events per tick (shots, impacts, one explosion every 2 s).
if (q.get('fx') === '1') {
  let tick = 2;
  window.setInterval(() => {
    const s = writeSnapshotHeader(
      buf,
      tick++,
      w,
      w,
      { zombies: zc, civilians: cc, corpses: 400, units: 9, projectiles: 12 },
      8,
    );
    const ev: number[][] = [
      [0, 905, 500, 0],
      [0, 915, 500, 0.1],
      [1, 970, 505, 0],
      [1, 972, 500, 0],
      [3, 960, 560, 0],
      [3, 962, 560, 0],
      [5, 940, 540, 0],
      tick % 40 === 0 ? [2, 990, 520, 12] : [4, 860, 690, 8],
    ];
    for (let i = 0; i < ev.length; i++) s.fx.set(ev[i] as number[], i * 4);
    if (tick % 40 !== 0 && tick % 20 !== 0) s.fx.set([1, 975, 502, 0], 7 * 4);
    for (const cb of listeners) cb(s);
  }, 50);
}

// Atmosphere fixtures: ?fire=1 burns a block of cells with smoke, ?lights=1 adds street lamps, ?thermal=1 starts in the thermal view,
// ?states=1 sets building states.
{
  const cs = map.cellSizeM;
  const n = map.widthCells;
  const grid = (): { widthCells: number; heightCells: number; cellSizeM: number; data: Uint8Array } => ({
    widthCells: n,
    heightCells: n,
    cellSizeM: cs,
    data: new Uint8Array(n * n),
  });
  if (q.has('fire')) {
    const fire = grid();
    const smoke = grid();
    const cx = Math.floor(900 / cs);
    const cy = Math.floor(520 / cs);
    for (let y = -6; y <= 6; y++)
      for (let x = -6; x <= 6; x++) {
        const d = Math.hypot(x, y);
        if (d < 4 && (x * 7 + y * 3) % 4 !== 0) fire.data[(cy + y) * n + cx + x] = Math.round(255 - d * 40);
        smoke.data[(cy + y - 4) * n + cx + x + 3] = Math.max(0, Math.round(220 - d * 22));
      }
    setAtmosphereField('fire', fire);
    setAtmosphereField('smoke', smoke);
  }
  if (q.has('lights')) {
    const light = grid();
    for (let y = 0; y < n; y += 6) for (let x = 0; x < n; x += 6) light.data[y * n + x] = 200;
    setAtmosphereField('light', light);
  }
  if (q.has('states')) {
    const st = new Map<number, 'damaged' | 'burning' | 'ruin'>();
    const near = Array.from({ length: map.buildings.count }, (_, b) => b)
      .map((b) => ({
        b,
        d: Math.hypot((map.buildings.x[b] as number) * cs - 920, (map.buildings.y[b] as number) * cs - 480),
      }))
      .sort((a, c) => a.d - c.d)
      .slice(0, 8);
    for (const [i, { b }] of near.entries()) st.set(b, i % 2 === 0 ? 'damaged' : 'ruin');
    setBuildingStates(st);
  }
  if (q.has('thermal')) thermalView.value = true;
}
