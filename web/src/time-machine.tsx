import { type ReactNode, memo, useEffect, useMemo, useRef } from "react";
import { PHONE } from "./device.ts";
import { film, leavePast, pace, play, studio } from "./past.ts";
import { PeriodStrip } from "./strip.tsx";
import { count, matcher, playYear, useApp } from "./store.ts";
import { filterName } from "./stage.tsx";
import { Together } from "./ui.tsx";
import { FEW, inside, season, yearOf } from "./year.ts";
import { place, tr } from "../../shared/lang.ts";

/** Around New Year the year can be watched as a short film. */
const YourYear = memo(function YourYear() {
  const brain = useApp((a) => a.brain), y = season(Date.now()), of = y ? yearOf(y) : null, enough = useMemo(() => !!of && !!brain && inside(brain, of) >= FEW, [brain, y]);
  return of && enough ? <button className="line your-year" onClick={() => playYear(of)}>{tr("Your {0}", of.label)}</button> : null;
});

/** The weeks at the bottom, and the button that plays them. */
export function TimeMachine() {
  const past = useApp((a) => a.past), playing = !!past?.playing;
  if (past?.film) return null;
  return (
    <>
      {past && (
        <div className="time-bar">
          <Together className="choices" aria-label={tr("How long it plays")}>{[15, 30, 60].map((s) => <button key={s} aria-pressed={past.secs === s} onClick={() => pace(s)}>{s} s</button>)}</Together>
          {!PHONE && <button className="line" onClick={() => void film()}>{tr("Save as video")}</button>}
          <button className="line" onClick={leavePast}>{tr("Back to today")}</button>
        </div>
      )}
      <button className="play" aria-label={playing ? tr("Pause") : tr("Play your brain from the start")} title={playing ? tr("Pause") : tr("Time machine: watch your brain grow")} onClick={play}>
        <svg width="10" height="10" viewBox="0 0 14 14" fill="currentColor">{playing ? <path d="M2.5 1.5h3v11h-3zM8.5 1.5h3v11h-3z" /> : <path d="M3 1.2v11.6L12.4 7z" />}</svg>
      </button>
      {!past && <YourYear />}
      <PeriodStrip />
    </>
  );
}

/** The day the brain is shown at, in place of the usual heading. */
export function PastHeading({ children }: { children?: ReactNode }) {
  const past = useApp((a) => a.past)!, brain = useApp((a) => a.brain)!, filter = useApp((a) => a.view.filter);
  const m = useMemo(() => matcher(brain, filter), [brain, filter]);
  const n = brain.ts.reduce((s, t, i) => s + (t <= past.t && (!m || m(i)) ? 1 : 0), 0);
  return (
    <div className="heading past">
      <h1>{new Date(past.t).toLocaleDateString(place("en-GB"), { day: "numeric", month: "long", year: "numeric" })}</h1>
      <span>{count(n)}{m ? ` ${filterName(filter) ? tr("in {0}", filterName(filter)) : tr("in a selection")}` : ""}</span>
      {children}
    </div>
  );
}

/** The video while it is being made, just as it will be saved. */
export function Studio() {
  const on = useApp((a) => a.past?.film ?? null), box = useRef<HTMLDivElement>(null), going = !!on;
  useEffect(() => { studio.show = (c) => { if (c) box.current?.replaceChildren(c); else box.current?.replaceChildren(); }; return () => { studio.show = null; }; }, []);
  return (
    <div className="studio" hidden={!going}>
      <div ref={box} />
      {on && <p role="status"><i style={{ width: `${(on.done / on.of) * 100}%` }} /><span>{tr("Saving your video, {0} of {1} s", Math.round(on.done), Math.round(on.of))}</span><button className="line" onClick={leavePast}>{tr("Cancel")}</button></p>}
    </div>
  );
}
