// Pixi renderer: baked city map, agents, debug overlays, camera, FPS measurement. Reads the sim only.
import { effect } from '@preact/signals';
import { Application, Container } from 'pixi.js';
import type { CreateRenderer } from '../core/types/app';
import { settings } from '../ui/settings/store';
import { Camera } from './camera';
import { FpsMeter } from './fps';
import { AgentsLayer } from './layers/agents';
import { PreviewLayer } from './layers/build-preview';
import { CorpseLayer } from './layers/corpses';
import { EconomyLayer } from './layers/economy-marks';
import { FireLayer } from './layers/fire';
import { FxLayer } from './layers/fx';
import { LightingLayer } from './layers/lighting';
import { ManholeLayer } from './layers/manholes';
import { MapLayer } from './layers/map-layer';
import { MoodLayer } from './layers/mood';
import { OverlayLayer } from './layers/overlay';
import { ProjectilesLayer } from './layers/projectiles';
import { RegimentsLayer } from './layers/regiments';
import { StructuresLayer } from './layers/structures';
import { ThermalLayer } from './layers/thermal';
import { UnitsLayer } from './layers/units';
import { WeatherLayer } from './layers/weather';
import { ZonesLayer } from './layers/zones';
import { palette } from './palette';
import {
  activeTool,
  mapBake,
  overlayMode,
  repurposeTarget,
  selectedStructure,
  thermalView,
} from './view-state';

export const createRenderer: CreateRenderer = async (host, sim) => {
  const app = new Application();
  await app.init({
    resizeTo: host,
    background: palette.background,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
  });
  host.appendChild(app.canvas);

  const world = new Container();
  const mapLayer = new MapLayer(app.renderer);
  const agents = new AgentsLayer(app.renderer);
  const overlay = new OverlayLayer();
  const corpses = new CorpseLayer(app.renderer);
  const zones = new ZonesLayer();
  const regimentsLayer = new RegimentsLayer();
  const structures = new StructuresLayer();
  const units = new UnitsLayer();
  const projectiles = new ProjectilesLayer();
  const fx = new FxLayer(app.renderer);
  const preview = new PreviewLayer();
  const economy = new EconomyLayer();
  const manholes = new ManholeLayer();
  const fire = new FireLayer();
  const thermal = new ThermalLayer();
  const lighting = new LightingLayer(app.renderer);
  const weather = new WeatherLayer();
  const mood = new MoodLayer();
  world.addChild(
    mapLayer.view,
    corpses.view,
    fx.ground,
    zones.view,
    structures.view,
    fire.ground,
    thermal.overlay,
    ...agents.civilianViews.map((c) => c.view),
    ...agents.zombieSets.map((z) => z.view),
    agents.density.view,
    units.view,
    projectiles.view,
    fx.view,
    fire.view,
    regimentsLayer.view,
    economy.view,
    manholes.view,
    preview.view,
    overlay.view,
  );
  weather.attachHeat(world);
  // Screen-space atmosphere above the world: weather tint, night, glow, particles, vignette.
  app.stage.addChild(world, weather.ground, lighting.view, lighting.glow, weather.sky, mood.view);

  const camera = new Camera(host, app.canvas, world);
  // Render scale and frame limit only change the picture, never the simulation (GDD 13).
  const stopQuality = effect(() => {
    const res = Math.min(window.devicePixelRatio || 1, 2) * (settings.renderScale.value / 100);
    app.renderer.resolution = res;
    app.renderer.resize(host.clientWidth, host.clientHeight);
    camera.apply();
  });
  const stopFps = effect(() => {
    app.ticker.maxFPS = settings.fpsLimit.value;
  });
  const meter = new FpsMeter();

  const onSnapshot = (s: NonNullable<typeof sim.curr>): void => {
    overlay.setWorldSize(s.widthM, s.heightM);
    camera.setWorldSize(s.widthM, s.heightM);
    agents.ingest(s);
    units.ingest(s);
    projectiles.ingest(s);
    fx.ingest(s, performance.now());
  };
  if (sim.curr) onSnapshot(sim.curr);
  const unsub = sim.onSnapshot(onSnapshot);
  const unsubZones = sim.onZones((z) => zones.setZones(z));
  const unsubStructures = sim.onStructures((list) => structures.setStructures(list));
  const unsubMap = sim.onMap((m) => {
    camera.refit();
    mapLayer.setMap(m);
    overlay.setMap(m);
    economy.setMap(m);
    regimentsLayer.setMap(m);
    manholes.setMap(m);
    fire.setMap(m);
    mapBake.map = m;
    mapBake.progress = 0;
  });

  app.renderer.on('resize', () => camera.apply());

  app.ticker.add((ticker) => {
    const now = performance.now();
    meter.tick(now);
    camera.update(ticker.deltaMS);
    mapLayer.update();
    mapBake.progress = mapLayer.progress;
    agents.update(sim.curr, sim.alpha(now), camera.zoom, now);
    corpses.update(sim.curr?.corpses ?? null, camera.zoom);
    zones.update(camera.zoom);
    const alpha = sim.alpha(now);
    structures.update(camera.zoom, selectedStructure.peek(), now);
    units.update(sim.units, alpha, camera.zoom, now);
    projectiles.update(alpha, camera.zoom);
    if (fx.update(ticker.deltaMS, camera.zoom, now)) camera.apply();
    economy.update(sim.mission, repurposeTarget.peek(), camera.zoom);
    manholes.update(
      camera.zoom,
      activeTool.peek() === 'sealManhole',
      settings.patternMode.peek(),
      sim.mission?.sewer,
    );
    preview.update(sim, camera.zoom, now);
    regimentsLayer.update(sim.mission?.regiments ?? [], camera.zoom);
    overlay.update(overlayMode.peek(), sim.debugField, camera.zoom);
    // Atmosphere (M7): reads MissionView.environment; free mode has none, so it stays day and clear.
    const env = sim.mission?.environment ?? null;
    const hot = thermalView.peek();
    const wide = sim.curr;
    agents.setThermal(hot);
    thermal.update(hot, wide?.widthM ?? 0, wide?.heightM ?? 0, units.view);
    fire.update(env, camera.zoom, now, hot);
    weather.update(env, now);
    lighting.update(env, camera.zoom, now, hot);
    mood.update(sim.mission?.morale ?? null, now);
  });

  return {
    fps: () => meter.fps(),
    destroy: () => {
      stopQuality();
      stopFps();
      unsub();
      unsubMap();
      unsubZones();
      unsubStructures();
      fx.destroy();
      lighting.destroy();
      weather.destroy();
      fire.destroy();
      camera.destroy();
      app.destroy(true, { children: true });
    },
  };
};
