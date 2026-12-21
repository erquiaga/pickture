"use client";

import { FEELS, type FeelKey, KINDS, type KindKey } from "@/lib/picks";

/** The two tap rows used by Tonight, Party and Explore: what kind of film, and (optionally) how it should feel. */
export function PickRows({
  kind,
  feel,
  onKind,
  onFeel,
  compact = false,
}: {
  kind: KindKey | null;
  feel: FeelKey | null;
  onKind: (k: KindKey | null) => void;
  onFeel: (f: FeelKey | null) => void;
  compact?: boolean;
}) {
  return (
    <>
      <section className="stack" style={{ gap: 10 }}>
        <div className="between">
          <h2>What kind?</h2>
          {kind && (
            <button className="clear" onClick={() => onKind(null)}>
              Any kind
            </button>
          )}
        </div>
        <div className="chips">
          {(Object.keys(KINDS) as KindKey[]).map((k) => (
            <button key={k} className="chip sm" aria-pressed={kind === k} onClick={() => onKind(kind === k ? null : k)}>
              {KINDS[k].label}
            </button>
          ))}
        </div>
      </section>
      <section className="stack" style={{ gap: 10 }}>
        <div className="between">
          <h2>How should it feel?{compact ? "" : <span className="optional"> Optional</span>}</h2>
          {feel && (
            <button className="clear" onClick={() => onFeel(null)}>
              Any feel
            </button>
          )}
        </div>
        <div className="feel">
          {(Object.keys(FEELS) as FeelKey[]).map((f) => (
            <button key={f} aria-pressed={feel === f} onClick={() => onFeel(feel === f ? null : f)}>
              {FEELS[f].label}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

export function describe(kind: KindKey | null | undefined, feel: FeelKey | null | undefined): string {
  if (!kind && !feel) return "Anything";
  return [feel && FEELS[feel].label, kind && KINDS[kind].label].filter(Boolean).join(" ");
}
