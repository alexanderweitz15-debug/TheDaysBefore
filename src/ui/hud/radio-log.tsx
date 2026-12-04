// Radio log (GDD 5, 14): newest message at the bottom. Priority is shown by mark and color from the palette.
import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { TICK_RATE } from '../../core/loop';
import type { SimView } from '../../core/types/app';
import { RADIO_HUD } from '../../data/hud-radio';
import { jumpCamera } from '../../render/view-state';
import { clock, t } from '../i18n';
import { radioText } from '../radio-text';
import { settings } from '../settings/store';
import { usePoll } from './use-poll';

export function RadioLog({ sim }: { sim: SimView }) {
  usePoll(500);
  const open = useSignal(true);
  const list = useRef<HTMLOListElement>(null);
  const messages = sim.mission?.radio ?? [];
  const last = messages[messages.length - 1]?.tick ?? -1;
  // Newest message at the bottom: keep the list scrolled down when one arrives.
  useEffect(() => {
    const el = list.current;
    if (el && last >= 0) el.scrollTop = el.scrollHeight;
  }, [last, open.value]);
  if (!sim.mission) return null;
  const preset = settings.tonePreset.value;
  return (
    <section class="sz-panel sz-radio" data-tutorial-id="hud-radio" aria-label={t('radio.title')}>
      <h3>
        {t('radio.title')}
        <button
          type="button"
          class="sz-btn sz-btn--compact sz-radio__toggle"
          aria-expanded={open.value}
          aria-label={open.value ? t('radio.collapse') : t('radio.expand')}
          onClick={() => (open.value = !open.value)}
        >
          {open.value ? '-' : '+'}
        </button>
      </h3>
      {open.value && (
        <ol class="sz-radio__list sz-mono" ref={list} aria-live="polite">
          {messages.length === 0 && <li class="sz-radio__empty">{t('radio.empty')}</li>}
          {messages.slice(-RADIO_HUD.visibleLines * 4).map((m) => (
            <li key={`${m.tick}-${m.key}-${m.sector}`} class={`sz-radio__msg sz-radio__msg--${m.priority}`}>
              <button
                type="button"
                class="sz-radio__line"
                title={`${t(`radio.priority.${m.priority}`)}: ${t('radio.goto')}`}
                onClick={() => jumpCamera(m.x, m.y)}
              >
                <span class="sz-radio__mark">
                  {RADIO_HUD.mark[m.priority]}
                  <span class="sz-sr">{t(`radio.priority.${m.priority}`)}</span>
                </span>
                <span class="sz-radio__time">{clock(m.tick / TICK_RATE)}</span>{' '}
                <span>{radioText(m, preset)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
