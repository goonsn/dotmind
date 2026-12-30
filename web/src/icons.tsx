/** Line drawings for the pages, on a square of 20. The side menu, the phone's bar and its menu all use them. */
import { tr } from "../../shared/lang.ts";
const DRAWN = {
  brain: "M10 16.5V4.2M10 4.2C9.300 2.700 6.600 2.600 5.900 4.400 4 4.600 3.100 6.500 3.900 8 2.300 9.100 2.400 11.700 4.100 12.500 3.900 14.500 5.900 15.900 7.500 15.200 8.200 16.700 9.400 16.900 10 16.500M10 4.200C10.700 2.700 13.400 2.600 14.100 4.400 16 4.600 16.900 6.500 16.100 8 17.700 9.100 17.600 11.700 15.900 12.500 16.100 14.500 14.100 15.900 12.500 15.200 11.800 16.700 10.600 16.900 10 16.500M6.500 8.200C7.700 8.200 8.300 8.900 8.300 10M13.500 8.200C12.300 8.200 11.700 8.900 11.700 10",
  notes: tr("M4.500 2.500h11v15h-11zM7.500 6.500h5M7.500 10h5M7.500 13.500h2.500"),
  write: tr("M12.500 4L16 7.500 7.500 16H4v-3.500zM10.500 6L14 9.500"),
  next: "M2.500 5.500a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0M2.500 14.500a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0M7.300 6.700L12 10L7.300 13.300M12 10h5.500M14.700 7.200L17.500 10l-2.800 2.800",
  table: tr("M2.500 3.500h15v13h-15zM2.500 8h15M2.500 12.300h15M8 3.500v13"),
  ask: "M2.500 3.500h15v10.500H9.500L6 17.500V14H2.500z",
  add: "M10 3v14M3 10h14",
  more: "M3 5.500h14M3 10h14M3 14.500h14",
  timeline: tr("M5.500 2.500v15M4 5h3v3H4zM4 12h3v3H4zM10 6.500h7M10 13.500h7"),
  review: tr("M4.500 2.500h11v15h-11zM7.300 10.200l2 2 3.700-4.200"),
  connections: tr("M2.500 4h6v6h-6zM11.500 10h6v6h-6zM5.500 10v3.500h6M14.500 10V6.500h-6"),
  "bring-in": "M10 2.500V12M6 8.200l4 4 4-4M3 12.500v5h14v-5",
  text: "M8 16L12.500 4L17 16M9.700 11.700h5.600M2.500 16L5 9.300L7.500 16M3.400 13.700h3.200",
  log: tr("M4.500 2.500h11v15h-11zM7.300 6h2.500M7.300 9h5.400M7.300 12h3.500"),
  update: "M16.500 10a6.500 6.500 0 1 1-2-4.700M16.500 2.500v3.700h-3.700",
} as const;
export type IconName = keyof typeof DRAWN;
export const Icon = ({ of, size = 20 }: { of: IconName; size?: number }) => <svg className="page-icon" width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.300" strokeLinejoin="miter" aria-hidden="true"><path d={DRAWN[of]} /></svg>;
