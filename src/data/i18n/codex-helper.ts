// Builds typed i18n key sets for the codex: codex.<id>.title and codex.<id> from [title, text] rows.
import type { CodexId } from '../codex';

export type CodexTexts<T extends string> = { [K in T as `codex.${K}.title`]: string } & {
  [K in T as `codex.${K}`]: string;
};

export function codexTexts<T extends CodexId>(rows: Record<T, readonly [string, string]>): CodexTexts<T> {
  const out: Record<string, string> = {};
  for (const [id, [title, text]] of Object.entries(rows) as [string, readonly [string, string]][]) {
    out[`codex.${id}.title`] = title;
    out[`codex.${id}`] = text;
  }
  return out as CodexTexts<T>;
}
