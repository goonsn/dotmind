import type { CSSProperties } from "react";
import { BODIES, type BodyName } from "../../shared/look.ts";
import type { KindName } from "../../shared/sight.ts";
import { tr } from "../../shared/lang.ts";

/** A small line drawing of every form and answer, on a square of 16. It is shown at twice that size, and the lines stay thin. */
const LINES: Record<KindName, string> = {
  grid: tr("M2.5 2.5h11v11h-11zM2.5 6.2h11M2.5 9.8h11M6.2 2.5v11M9.8 2.5v11"),
  ribbon: "M2 3.5h9a2.25 2.25 0 0 1 0 4.5H5a2.25 2.25 0 0 0 0 4.5h9",
  wheel: "M8 1.8a6.2 6.2 0 1 0 .01 0M8 5.6a2.4 2.4 0 1 0 .01 0M8 1.8v3.8M8 10.4v3.8M1.8 8h3.8M10.4 8h3.8",
  spheres: "M6 5.2a4 4 0 1 0 .01 0M12 2a2.1 2.1 0 1 0 .01 0M12.8 9.7a1.3 1.3 0 1 0 .01 0",
  shells: "M8 1.8a6.2 6.2 0 1 0 .01 0M8 4.2a3.8 3.8 0 1 0 .01 0M8 6.5a1.5 1.5 0 1 0 .01 0",
  galaxy: "M8 8c0-1.9 3.2-1.7 3.2.7 0 3-5 3.9-7 1C2 6.3 5 2 9 2.2M8 8c0 1.9-3.2 1.7-3.2-.7 0-3 5-3.9 7-1C14 9.7 11 14 7 13.8",
  tree: "M8 14.5V7M8 11L4 7.5V4.5M8 9l4-3.5V2.5M8 7V1.8M4 7.5H1.8M12 5.5h2.4",
  clusters: "M4.8 2.2a2.6 2.6 0 1 0 .01 0M11.6 4.6a2 2 0 1 0 .01 0M7.8 9.6a2.1 2.1 0 1 0 .01 0",
  folders: tr("M1.5 2.5h13v11h-13zM3.5 4.5h4.5v7H3.5zM10 4.5h2.5v3H10zM10 9.5h2.5v2H10z"),

  stream: "M1.5 6C5 6 5 2.5 8.5 2.5S12 5 14.5 5M1.5 8C5 8 6 7 8.5 7s3.5 1 6 1M1.5 10C5 10 5 13.5 8.5 13.5S12 11 14.5 11",
  flow: "M2.5 2v5M2.5 9v5M13.5 2v5M13.5 9v5M2.5 4.5C8 4.5 8 11.5 13.5 11.5M2.5 11.5C8 11.5 8 4.5 13.5 4.5",
  chord: "M8 1.8a6.2 6.2 0 1 0 .01 0M3.6 3.6Q8 8 14 6.6M2 9.4Q8 8 11.4 13.2M4.8 13.3Q8 8 9.8 2.1",
  clock: "M8 1.8a6.2 6.2 0 1 0 .01 0M8 4.3V8l2.7 1.7",
  calendar: tr("M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 1.5v3M10.5 1.5v3M5 9h1.5M9.5 9H11M5 11.3h1.5"),
  returns: "M1.5 12.5h13M2.5 12.5a2.7 5 0 0 1 5.4 0M7.9 12.5a2.8 8.5 0 0 1 5.6 0",
  lifelines: "M1.5 3.5h8M1.5 2v3M9.5 2v3M5.5 8h9M5.5 6.5v3M14.5 6.5v3M3.5 12.5h7M3.5 11v3M10.5 11v3",
  balance: "M1.5 8h13M1.5 8C4 8 4 3 6.5 3S9 5.5 11 5.5 13 8 14.5 8M1.5 8C4 8 4.5 11 7 11s2 2 4.5 2S13 8 14.5 8",
  waves: "M1.5 5.5c2.5 0 2.5-3 4.5-3s2 3 8.5 3M1.5 9.5c5 0 5-3 7-3s2 3 6 3M1.5 13.5c2 0 2-3 4-3s2 3 9 3",
  columns: "M2.5 13.5v-5h2.5v5M6.75 13.5v-11h2.5v11M11 13.5v-8h2.5v8M1.5 13.5h13",
  bars: "M2.5 2.5h11V5h-11M2.5 6.75h8v2.5h-8M2.5 11h5v2.5h-5M2.5 1.5v13",
  ranks: "M1.5 3.5h3l7 9h3M1.5 8h3l7-4.5h3M1.5 12.5h3L11.5 8h3",
  quiet: "M1.5 8h1.5M4 4v8M6 6v4M8 7.5v1M10 7.5v1M12 3v10M14 6v4",
  horizon: "M1.5 6.5h13M1.5 6.5l3-4 3 4M9 6.5l2-2.5 2 2.5M1.5 13.5h13M4 13.5l2.5-3 2.5 3M9 13.5l2.5-4 2.5 4",
  transitions: "M2 5h11M10 2l3 3-3 3M14 11H3M6 8l-3 3 3 3",
  lanes: "M1.5 3.5h5M9 3.5h5.5M1.5 8H4M6.5 8h6M3.5 12.5h7M12.5 12.5h2",
  ledger: tr("M2.5 1.5h11v13h-11zM5 5h3M10 5h1.5M5 8h3M10 8h1.5M5 11h3M10 11h1.5"),
  forgotten: "M8 6.2a1.8 1.8 0 1 0 .01 0M8 1.8a6.2 6.2 0 0 1 6.2 6.2M12.4 12.4A6.2 6.2 0 0 1 8 14.2M3.6 12.4A6.2 6.2 0 0 1 1.8 8M3.6 3.6l.6-.5",
  together: "M5.8 3.8a4.2 4.2 0 1 0 .01 0M10.2 3.8a4.2 4.2 0 1 0 .01 0",
  sparkline: "M1.5 11l2.5-4 2.5 2.5L9 3.5l2.5 5 3-4M1.5 14h13",
  candles: tr("M4 1.5v3M4 10v3M2.5 4.5h3V10h-3zM8 4v2.5M8 11.5v3M6.5 6.5h3v5h-3zM12 1.5v1.5M12 7.5v3M10.5 3h3v4.5h-3z"),
};
const ORDER = Object.keys(BODIES) as BodyName[];
export const KindIcon = ({ of }: { of: KindName }) => <svg width="32" height="32" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d={LINES[of]} vectorEffect="non-scaling-stroke" /></svg>;
/** A picture of the model itself. All of them lie side by side in one file, in the order of the list. `node scans/shapes.mjs` makes it. */
export const BodyIcon = ({ of }: { of: BodyName }) => <i className="shape" style={{ "--at": ORDER.indexOf(of) } as CSSProperties} />;
