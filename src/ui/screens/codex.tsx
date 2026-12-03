// Codex (GDD 15, screen 9): rubrics pathogens, zombie types, units, mutations, mechanics. Opens from the main menu and
// the pause menu. In a mission only unlocked entries are readable (MissionView.codex), outside a mission all are.
import type { UnitTypeId } from '../../core/commands';
import type { SimView } from '../../core/types/app';
import type { ZombieType } from '../../core/types/zones';
import {
  CODEX_ALWAYS_OPEN,
  CODEX_ENTRIES,
  CODEX_RUBRICS,
  type CodexEntry,
  type CodexId,
  type CodexRubric,
} from '../../data/codex';
import { FAMILIES } from '../../data/pathogens/families';
import { ZOMBIE_LOOK } from '../../data/render';
import { UNITS } from '../../data/units/present';
import { SPECIAL_TYPES } from '../../data/zombies/types';
import { ZOMBIE_TYPE_SPECS } from '../../data/zombies/viral-types';
import { type PatternName, palette, toCss } from '../../render/palette';
import { ShapeSvg } from '../components/shape-svg';
import { usePoll } from '../hud/use-poll';
import { numberLocale, t } from '../i18n';
import { settings } from '../settings/store';
import { codexOpen, codexRubric, codexSelected } from '../ui-state';

type Stat = [label: string, value: string];

/** Unlocked ids of the running mission, or null outside a mission (everything readable). */
function unlockedSet(sim: SimView): Set<string> | null {
  const m = sim.mission;
  if (!m) return null;
  return new Set<string>([...CODEX_ALWAYS_OPEN, ...(m.codex?.unlocked ?? [])]);
}

function pct(v: number): string {
  return `${Math.round(v * 100)} %`;
}

function pathogenStats(id: string): Stat[] {
  const f = FAMILIES[id as keyof typeof FAMILIES];
  if (!f) return [];
  const rise =
    f.corpseBecomes === 'none'
      ? t('codex.stat.rise.none')
      : t(f.corpseBecomes === 'zombie' ? 'codex.stat.rise.zombie' : 'codex.stat.rise.fruitingBody', {
          pct: Math.round(f.corpseRiseChance * 100),
          s: f.corpseRiseDelayS,
        });
  return [
    [t('codex.stat.infect'), pct(f.infectChance)],
    [
      t('codex.stat.incubation'),
      t('codex.stat.incubation.value', { min: f.incubationMinS, max: f.incubationMaxS }),
    ],
    [t('codex.stat.rise'), rise],
    [t('codex.stat.route'), f.routes.map((r) => t(`codex.stat.route.${r}`)).join(', ')],
  ];
}

function zombieStats(id: string): Stat[] {
  const spec = ZOMBIE_TYPE_SPECS[id as keyof typeof ZOMBIE_TYPE_SPECS] ?? SPECIAL_TYPES[id as ZombieType];
  if (!spec) return [];
  const small = (spec as { smallArmsArmor?: number }).smallArmsArmor;
  const out: Stat[] = [
    [t('codex.stat.speed'), t('codex.stat.speed.value', { v: spec.speedMps.toLocaleString(numberLocale()) })],
    [t('codex.stat.hp'), String(spec.hp)],
    [t('codex.stat.armor'), pct(spec.armor)],
  ];
  if (small) out.push([t('codex.stat.armorSmall'), pct(small)]);
  return out;
}

function unitStats(id: string): Stat[] {
  const u = UNITS[id as UnitTypeId];
  if (!u) return [];
  const out: Stat[] = [
    [t('codex.stat.size'), String(u.size)],
    [t('codex.stat.hp'), String(u.hpPerMember)],
    [t('codex.stat.range'), `${u.rangeM} m`],
  ];
  if (u.dps > 0) out.push([t('codex.stat.dps'), String(u.dps)]);
  if (u.cost > 0) out.push([t('codex.stat.cost'), String(u.cost)]);
  return out;
}

const PATTERN_MARK: Record<PatternName, string> = {
  filled: '■',
  outline: '□',
  ring: '◎',
  'double-line': '═',
  dots: '∷',
  hatch: '▨',
  mesh: '▦',
  waves: '≈',
  cloud: '☁',
  grid: '▥',
  concentric: '◉',
  exclamation: '!',
};

function Silhouette({ entry }: { entry: CodexEntry }) {
  const id = entry.id;
  if (entry.rubric === 'zombies') {
    const look = ZOMBIE_LOOK[id as ZombieType];
    const fam = look.family === 'animal' ? 'viral' : look.family;
    return (
      <div class="sz-codex__sil" role="img" aria-label={t('codex.stat.silhouette')}>
        <ShapeSvg shape={look.shape} color={toCss(palette.infection[fam].color)} size={72} />
      </div>
    );
  }
  if (entry.rubric === 'pathogens') {
    const inf = palette.infection[id as keyof typeof palette.infection];
    return (
      <div class="sz-codex__sil" style={{ color: toCss(inf.color) }} aria-hidden="true">
        <span class="sz-codex__swatch" style={{ background: toCss(inf.color) }} />
        {settings.patternMode.value && <span class="sz-codex__pattern">{PATTERN_MARK[inf.pattern]}</span>}
      </div>
    );
  }
  return null;
}

function Detail({ entry, unlocked }: { entry: CodexEntry; unlocked: boolean }) {
  if (!unlocked)
    return (
      <article class="sz-codex__detail">
        <h3>{t('codex.locked.title')}</h3>
        <p>{t('codex.locked')}</p>
      </article>
    );
  const stats =
    entry.rubric === 'pathogens'
      ? pathogenStats(entry.id)
      : entry.rubric === 'zombies'
        ? zombieStats(entry.id)
        : entry.rubric === 'units'
          ? unitStats(entry.id)
          : [];
  return (
    <article class="sz-codex__detail" data-tutorial-id="codex-detail">
      <h3>{t(`codex.${entry.id}.title`)}</h3>
      <Silhouette entry={entry} />
      <p>{t(`codex.${entry.id}`)}</p>
      {stats.length > 0 && (
        <dl class="sz-codex__stats" aria-label={t('codex.stats')}>
          {stats.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd class="sz-mono">{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}

export function Codex({ sim }: { sim: SimView }) {
  usePoll(1000);
  if (!codexOpen.value) return null;
  const open = unlockedSet(sim);
  const rubric: CodexRubric = codexRubric.value;
  const entries = CODEX_ENTRIES.filter((e) => e.rubric === rubric);
  const known = (id: CodexId): boolean => open === null || open.has(id);
  const sel = CODEX_ENTRIES.find((e) => e.id === codexSelected.value && e.rubric === rubric);
  const total = CODEX_ENTRIES.length;
  const count = open === null ? total : CODEX_ENTRIES.filter((e) => open.has(e.id)).length;
  return (
    <section class="sz-panel sz-codex" aria-label={t('codex.title')} data-tutorial-id="codex">
      <header>
        <h2>{t('codex.title')}</h2>
        <span class="sz-mono sz-codex__progress">{t('codex.progress', { n: count, total })}</span>
        <button
          type="button"
          class="sz-btn sz-btn--compact"
          data-tutorial-id="codex-close"
          onClick={() => (codexOpen.value = false)}
        >
          {t('codex.close')}
        </button>
      </header>
      <div class="sz-codex__tabs" role="tablist">
        {CODEX_RUBRICS.map((r) => (
          <button
            key={r}
            type="button"
            role="tab"
            class="sz-btn sz-btn--compact"
            aria-selected={rubric === r}
            data-tutorial-id={`codex-tab-${r}`}
            onClick={() => (codexRubric.value = r)}
          >
            {t(`codex.rubric.${r}`)}
          </button>
        ))}
      </div>
      <div class="sz-codex__body">
        <ul class="sz-codex__list">
          {entries.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                class="sz-btn sz-btn--compact"
                aria-pressed={sel?.id === e.id}
                data-tutorial-id={`codex-entry-${e.id}`}
                onClick={() => (codexSelected.value = e.id)}
              >
                {known(e.id) ? t(`codex.${e.id}.title`) : t('codex.locked.title')}
              </button>
            </li>
          ))}
        </ul>
        {sel ? (
          <Detail entry={sel} unlocked={known(sel.id)} />
        ) : (
          <p class="sz-codex__hint">{t('codex.select')}</p>
        )}
      </div>
    </section>
  );
}
