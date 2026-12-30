import { type Cast, useCast } from "./cast.ts";
import { BodyIcon, KindIcon } from "./kind-icons.tsx";
import { useMemo, useRef, useState } from "react";
import { calledIn, groupNames, homeOf } from "../../shared/groups.ts";
import { ORGANS } from "../../shared/homes.ts";
import { BODIES, PULSING, type BodyName, type DotForm, FORMS, type Look, ONES, RANGES, THEMES, inkOn, LINKS, type LinkStyle, drifting } from "../../shared/look.ts";
import { needs, REAL, SCANNED } from "./brain/scans.ts";
import { PALETTES, type PaletteName, colorOf, soften, stripOf } from "../../shared/palette.ts";
import { DIMS, KINDS, type KindName, type Order, type Sight, type Tint, kindOf } from "../../shared/sight.ts";
import type { Dim } from "../../shared/types.ts";
import { PARTS } from "./brain/anatomy.ts";
import { axesOf, tinting, valuesOf } from "./brain/arrange.ts";
import { PHONE } from "./device.ts";
import { useSheet } from "./pull.ts";
import { ahead } from "./past.ts";
import { aloneWith, takePicture } from "./picture.tsx";
import { Choices, Choose, Colour, Drop, Slide, Toggle, useSlider } from "./controls.tsx";
import { Language } from "./language.tsx";
import { Dot, Select, useFocusIn, Together } from "./ui.tsx";
import { api, dealOrgans, fail, filterBy, get, matcher, num, resetView, set, setBig, setGroup, setLook, setSight, useApp, useGroups, useTenants } from "./store.ts";
import { key as mark, small, tr } from "../../shared/lang.ts";
import { rich } from "./rich.tsx";

const X = () => <svg width="11" height="11" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg>;


/** Three lines with a knob on each. Opens the view menu. */
export function SlidersButton() {
  const on = useApp((a) => a.viewMenu);
  return (
    <button className="sliders" aria-label={tr("View settings")} title={tr("View settings")} aria-expanded={on} onClick={() => set({ viewMenu: !on })}>
      <svg width="21" height="19" viewBox="0 0 17 15" fill="none" stroke="currentColor" strokeWidth="1.3">
        <path d="M0 2.5h9.4M13 2.5h4M0 7.5h3M6.6 7.5H17M0 12.5h7.4M11 12.5h6" /><circle cx="11.2" cy="2.5" r="1.7" /><circle cx="4.8" cy="7.5" r="1.7" /><circle cx="9.2" cy="12.5" r="1.7" />
      </svg>
    </button>
  );
}

export function ViewMenu() {
  const look = useApp((a) => a.look), sight = useApp((a) => a.sight), sample = useApp((a) => a.server!.record === "sample"), some = useApp((a) => !!a.brain?.ids.length);
  const [more, setMore] = useState(() => localStorage.getItem("dotmind.fewer") !== "1");
  // Topics have their names on the lines, organs beside the body, and a form has its own. Without any of these, only the projects have one.
  const small = sight.mix > 0.5 || look.body === "grown" || look.links, named = look.names || (look.tags && small);
  const fold = () => { localStorage.setItem("dotmind.fewer", more ? "1" : ""); setMore(!more); }, box = useRef<HTMLElement>(null);
  useFocusIn(box); useSheet(box, () => set({ viewMenu: false }));
  return (
    <aside className="side view-menu" ref={box} tabIndex={-1} aria-label={tr("View settings")}>
      <header><h2>{tr("View")}</h2><button className="quiet icon" aria-label={tr("Close view settings")} onClick={() => set({ viewMenu: false })}><X /></button></header>
      <div className="side-body">
        <Language />
        <Toggle label="specksight" on={sight.on} set={(on) => { setSight({ on }); set({ shut: false, ...(PHONE && on && { viewMenu: false }) }); }} />
        {!sight.on && sight.mix > 0.5 && <button className="link" onClick={() => setSight({ mix: 0 })}>{tr("Back to anatomy")}</button>}
        <h3>{tr("Dots")}</h3>
        <Knob label={tr("Dot size")} k="dotSize" />
        <h3>{tr("Lines")}</h3>
        <Toggle label={tr("Show every line")} on={look.links} set={(links) => setLook({ links })} />
        {look.links && (sight.mix > 0.5 && (sight.kind === "wheel" || !kindOf(sight.kind).form)
          ? <p className="small soft">{sight.kind === "wheel" ? tr("The wheel already draws its own lines. You see these in the brain and the other forms.") : tr("You see these in the brain and the forms, not on a chart.")}</p>
          : <><Choices three label={tr("Drawn as")} value={look.linkStyle} of={(Object.entries(LINKS) as [LinkStyle, string][]).map(([k, n]) => [k, tr(n)] as const)} set={(linkStyle) => setLook({ linkStyle })} /><Knob label={tr("Brightness")} k="linkFaint" />{look.linkStyle === "dots" && <Knob label={tr("How many")} k="linkMany" />}</>)}
        <Toggle label={PHONE ? tr("Show when touching") : tr("Show when hovering")} on={look.ties} set={(ties) => setLook({ ties })} />
        <DataColours />
        <h3>{tr("Projects")}</h3>
        <Toggle label={tr("Colours slowly shift")} on={look.drift} set={(drift) => setLook({ drift })} />
        {drifting(look) && <Knob label={tr("Shift speed")} k="shift" />}
        <Toggle label={tr("Mix projects together")} on={look.mixed && !look.names} set={(mixed) => setLook({ mixed, ...(mixed && { names: false }) })} />
        <Organs />
        <Toggle label={tr("Show names")} on={named} set={(on) => setLook(on ? { tags: true, names: !small } : { tags: false, names: false })} />
        {named && small && sight.mix <= 0.5 && <Choices label={tr("Names of")} value={look.names ? "projects" : "small"} of={[["small", look.body === "grown" ? tr("Organs") : tr("Topics")], ["projects", tr("Projects")]]} set={(of) => setLook({ tags: true, names: of === "projects" })} />}
        <Grouping />
        {sight.mode === "groups" && <Sorter />}
        {more && (
          <>
            <h3>{tr("Show")}</h3>
            <Toggle label={tr("Your notes")} on={sight.notes} set={(notes) => setSight({ notes })} />
            <Toggle label={tr("Chats and files")} on={sight.record} set={(record) => setSight({ record })} />
            <Toggle label={tr("Today")} on={look.today} set={(today) => setLook({ today })} />
            <h3>{tr("Motion")}</h3>
            <Toggle label={tr("Turning")} on={look.turning} set={(turning) => setLook({ turning })} />
            {look.turning && <Slide label={tr("Rotation speed")} value={look.spin} range={RANGES.spin} set={(spin) => setLook({ spin })} />}
            {!(look.body === "nerves" && sight.mix <= 0.5) && <Toggle label={tr("Limit rotation")} on={look.limit} set={(limit) => setLook({ limit })} />}
            <h3>{tr("Sound")}</h3>
            <Toggle label={tr("Sound effects")} on={look.sounds} set={(sounds) => setLook({ sounds })} />
            <Drop open={look.sounds}><Knob label={tr("Volume")} k="soundLoud" /></Drop>
          </>
        )}
        <button className="link" style={{ marginTop: 12 }} aria-expanded={more} onClick={fold}>{more ? tr("Fewer options") : tr("More options")}</button>
      </div>
      {more && (
        <footer>
          {some && <button className="link" onClick={takePicture}>{tr("Save as picture")}</button>}
          {some && <button className="link" title={PHONE ? undefined : tr("H does the same")} onClick={() => aloneWith(true)}>{tr("Only the brain")}</button>}
          {some && <button className="link" onClick={() => set({ tour: 1, viewMenu: false, shut: true })}>{tr("Walkthrough")}</button>}
          <button className="link" onClick={() => api("setting", { key: "sample", value: sample ? "off" : "on" }).catch(fail)}>{sample ? tr("Go to my record") : tr("Show the sample")}</button>
          <button className="link" onClick={resetView}>{tr("Reset")}</button>
        </footer>
      )}
    </aside>
  );
}

/** Every project on its own, or a few big folders. */
function Grouping() {
  const big = useApp((a) => a.sight.mode === "groups");
  return <Choices label={tr("Projects")} value={big ? "big" : "all"} of={[["all", tr("Every project")], ["big", tr("Big folders")]]} set={(v) => setBig(v === "big")} />;
}
/** The colours of the dots: a ready set, or everything in shades of one colour. */
function DataColours() {
  const look = useApp((a) => a.look);
  const row = (key: string, name: string, strip: string[], on: boolean, pick: () => void) => (
    <button key={key} aria-pressed={on} onClick={pick}><span>{name}</span><span className="strip-of" aria-hidden="true">{strip.map((c, i) => <i key={i} style={{ background: soften(c, look.vivid) }} />)}</span></button>
  );
  return (
    <>
      <h3>{tr("Data colours")}</h3>
      <Together className="palettes" aria-label={tr("Data colours")}>
        {(Object.keys(PALETTES) as PaletteName[]).map((k) => row(k, tr(PALETTE_NAMES[k]), stripOf(k), !look.one && look.palette === k, () => setLook({ palette: k, own: {}, one: "" })))}
        {row("one", tr("One colour"), stripOf("dotmind", look.one || ONES[0][1]), !!look.one, () => setLook({ one: look.one || ONES[0][1] }))}
      </Together>
      {look.one && (
        <>
          <Together className="ones" aria-label={tr("The one colour")}>{ONES.map(([name, c]) => <button key={c} title={tr(name)} aria-label={tr(name)} aria-pressed={c === look.one} style={{ background: c }} onClick={() => setLook({ one: c })} />)}</Together>
          <Colour label={tr("Any other colour")} value={look.one} set={(one) => setLook({ one })} />
          <Toggle label={tr("Lines and shapes too")} on={look.oneAll} set={(oneAll) => setLook({ oneAll })} />
        </>
      )}
    </>
  );
}

/** The parts of the body, and what belongs to the one that is showing. */
function Anatomy() {
  const [at, setAt] = useState<BodyName | null>(null), rest = useRef(0);
  const inEye = useApp((a) => a.view.filter.small) === "eye", look = useApp((a) => a.look), hearts = look.body === "heart" || look.body === "grown", pulses = PULSING.includes(look.body) && !(look.body === "heart" && look.heartbeat), strings = !SCANNED.includes(look.body) || look.body === "liver";
  return (
    <>
      <h3 className="named">{tr("Forms")}<span>{tr(BODIES[at ?? look.body])}</span></h3>
      <Together className="choices kinds shapes" aria-label={tr("Forms")} onMouseLeave={() => setAt(null)}>
        {(Object.entries(BODIES) as [BodyName, string][]).map(([k, name]) => <button key={k} title={tr(name)} aria-label={tr(name)} aria-pressed={k === look.body} onPointerEnter={() => { setAt(k); rest.current = window.setTimeout(() => ahead.of?.(k), 70); }} onPointerLeave={() => clearTimeout(rest.current)} onFocus={() => setAt(k)} onBlur={() => setAt(null)} onClick={() => { setLook({ body: k, ...(["nerves", "spine", "eye", "lungs"].includes(k) && { limit: true }) }); setSight({ mix: 0 }); set({ picked: get().picked + 1 }); }}><BodyIcon of={k} /></button>)}
      </Together>
      {look.body === "brain" && <><div style={{ height: 6 }} /><Toggle label={tr("Brain stem")} on={look.stem} set={(stem) => setLook({ stem })} /></>}
      {(look.body === "eye" || inEye) && <><div style={{ height: 6 }} /><Toggle label={PHONE ? tr("Looks at your finger") : tr("Looks at your mouse")} on={look.follow} set={(follow) => setLook({ follow })} /><Toggle label={tr("Pupil reacts to light")} on={look.pupil} set={(pupil) => setLook({ pupil })} /></>}
      {look.body === "skeleton" && <><div style={{ height: 6 }} /><Toggle label={tr("Points to grab")} on={look.grab} set={(grab) => setLook({ grab })} /></>}
      {look.body === "nerves" && <><div style={{ height: 6 }} /><Toggle label={tr("Notes all over the back")} on={look.back} set={(back) => setLook({ back })} /></>}
      {look.body === "grown" && <><div style={{ height: 6 }} /><Toggle label={tr("Whole body now")} on={look.whole} set={(whole) => setLook({ whole })} /><p className="small">{look.whole ? tr("Every bone and organ holds some of your notes. Click one to go in, or zoom in to open single notes.") : tr("Chats fill the brain. Notes and files fill the stem and the spine. When one is full, a skeleton grows around them, and then its organs.")}</p></>}
      {look.body !== "brain" && (
        <>
          {hearts && <><h3>{tr("Heart")}</h3><Toggle label={tr("Real heartbeat")} on={look.heartbeat} set={(heartbeat) => setLook({ heartbeat })} /><Drop open={look.heartbeat}><Knob label={tr("Beats a minute")} k="heartRate" show={String(Math.round(look.heartRate))} /><Toggle label={tr("Faster on busy days")} on={look.busy} set={(busy) => setLook({ busy })} /><div className="set"><span>{tr("Sound")}</span><Choices label={tr("Heartbeat sound")} value={look.heartSound ? "on" : "off"} of={[["on", tr("Enabled")], ["off", tr("Disabled")]]} set={(v) => setLook({ heartSound: v === "on" })} /></div><Drop open={look.heartSound}><Knob label={tr("Volume")} k="heartLoud" /></Drop></Drop></>}
          <h3>{pulses ? tr("Nerves") : tr("Detail")}</h3>
          {pulses && <Toggle label={tr("Pulses")} on={look.pulse} set={(pulse) => setLook({ pulse })} />}
          {pulses && look.pulse && <Knob label={tr("Pulse speed")} k="pulseSpeed" />}
          {pulses && look.pulse && <Knob label={tr("Time between")} k="pulseEvery" show={`${look.pulseEvery.toFixed(1)} s`} />}
          <Knob label={tr("Brightness")} k="nerveFaint" />
          <Knob label={tr("Thickness")} k="nerveWidth" />
          {strings && <Choose label={tr("Drawn as")} value={look.nerveStyle} of={[["dots", tr("Strings of dots")], ["lines", tr("Smooth lines")]]} set={(nerveStyle) => setLook({ nerveStyle })} />}
        </>
      )}
      {(REAL.includes(look.body) || needs(look.body).includes("folds")) && <p className="small soft" style={{ marginTop: 14 }}>{tr("Made from BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.")}</p>}
    </>
  );
}
function Knob({ label, k, show }: { label: string; k: keyof typeof RANGES; show?: string }) {
  const value = useApp((a) => a.look[k]);
  return <Slide label={label} value={value} range={RANGES[k]} show={show} set={(v) => setLook({ [k]: v } as Partial<Look>)} />;
}

/** How everything is drawn and coloured, whichever form is showing. */
function Style() {
  const look = useApp((a) => a.look), all = useApp((a) => a.server!.folders), folders = useGroups()?.folders ?? all, auto = inkOn(look.page);
  const same = Object.entries(THEMES).find(([, t]) => Object.entries(t).every(([k, v]) => (look as any)[k] === v))?.[0] ?? "";
  return (
    <>
      <details>
        <summary>{tr("Dots")}</summary>
        <Choose label={tr("Drawn as")} value={look.dotForm} of={(Object.entries(FORMS) as [DotForm, string][]).map(([k, n]) => [k, tr(n)] as const)} set={(dotForm) => setLook({ dotForm })} />
        <Knob label={tr("Glow")} k="glow" /><Knob label={tr("Depth")} k="depth" />{!["brain", "spine", "nerves", "grown"].includes(look.body) && <Knob label={tr("Empty dots")} k="spare" />}<Knob label={tr("Breathing")} k="breathe" />
      </details>
      <details>
        <summary>{tr("Theme")}</summary>
        <Choices label={tr("Theme")} value={same} of={Object.entries(THEMES).map(([k, t]) => [k, <><i className="chip-color" style={{ background: t.page, boxShadow: `inset -4px 0 0 ${t.mark}` }} />{tr(THEME_NAMES[k] ?? k)}</>] as const)} set={(k) => setLook({ ...THEMES[k], one: "" })} />
        <div style={{ height: 6 }} />
        <Colour label={tr("Background")} value={look.page} set={(page) => setLook({ page })} />
        <Colour label={tr("Menu")} value={look.menu} set={(menu) => setLook({ menu })} />
        <Colour label={tr("Chat")} value={look.chat} set={(chat) => setLook({ chat })} />
        <Colour label={tr("Text")} value={look.text} auto={auto} set={(text) => setLook({ text })} />
        {!(look.one && look.oneAll) && <><Colour label={tr("Borders")} value={look.lines} auto={auto} set={(lines) => setLook({ lines })} />
        <Colour label={tr("Page marker")} value={look.mark} set={(mark) => setLook({ mark })} />
        <Colour label={tr("Nerves")} value={look.nerveColor} auto={auto} set={(nerveColor) => setLook({ nerveColor })} />
        <Colour label={tr("Pulse")} value={look.pulseColor} auto={auto} set={(pulseColor) => setLook({ pulseColor })} /></>}
      </details>
      <details>
        <summary>{tr("Project colours")}</summary>
        <Knob label={tr("Colour strength")} k="vivid" />
        {!look.one && <>
        {folders.filter((f) => f.count).slice(0, 30).map((f) => <Colour key={f.id} label={f.name} value={colorOf(f.color)} set={(c) => setLook({ own: { ...look.own, [slot(f.color, look.palette)]: c } })} />)}
        <Colour label={tr("Unsorted")} value={colorOf(-1)} set={(c) => setLook({ own: { ...look.own, "-1": c } })} />
        </>}
      </details>
    </>
  );
}
const PALETTE_NAMES: Record<PaletteName, string> = { dotmind: mark("Default"), lava: mark("Lava"), ocean: mark("Ocean"), forest: mark("Forest"), aurora: mark("Aurora"), sunset: mark("Sunset"), candy: mark("Candy"), neon: mark("Neon"), ice: mark("Ice"), mono: mark("Mono") };
const THEME_NAMES: Record<string, string> = { Black: mark("Black"), White: mark("White"), Paper: mark("Paper"), Midnight: mark("Midnight"), Wine: mark("Wine"), Terminal: mark("Terminal") };
const slot = (color: number | null, p: PaletteName) => String(color == null || color < 0 ? -1 : color % PALETTES[p].length);

const DIM_NAMES: Record<Dim, string> = { folder: tr("Project"), year: tr("Year"), month: tr("Month"), week: tr("Week"), day: tr("Day"), weekday: tr("Weekday"), hour: tr("Hour"), source: tr("Source"), speaker: tr("Speaker"), tag: tr("Tag") };
const ORDERS: [Order, string][] = [["count", tr("Largest first")], ["date", tr("Date")], ["name", tr("Name")]];
const picks = (form: boolean) => (Object.keys(KINDS) as KindName[]).filter((k) => !!kindOf(k).form === form).map((k) => [k, tr(KINDS[k].name)] as const);
const FORM_KINDS = picks(true), ANSWERS = picks(false);

/** A row of small drawings to pick from. The name of the chosen one, or of the one pointed at, stands beside the heading. */
function Kinds({ label, of, value, set }: { label: string; of: typeof FORM_KINDS; value: KindName; set: (k: KindName) => void }) {
  const [at, setAt] = useState<KindName | null>(null), shown = at ?? (of.some(([k]) => k === value) ? value : null);
  return (
    <>
      <h3 className="named">{label}<span>{shown && tr(KINDS[shown].name)}</span></h3>
      <Together className="choices kinds" aria-label={label} onMouseLeave={() => setAt(null)}>
        {of.map(([k, name]) => <button key={k} title={`${name}: ${tr(KINDS[k].ask)}`} aria-label={name} aria-pressed={k === value} onMouseEnter={() => setAt(k)} onFocus={() => setAt(k)} onBlur={() => setAt(null)} onClick={() => set(k)}><KindIcon of={k} /></button>)}
      </Together>
    </>
  );
}

/** Graphs that write no number next to a name, and graphs that show every topic whatever is chosen. */
const NO_COUNTS = new Set<KindName>(["clock", "calendar", "columns", "quiet", "ledger", "sparkline", "candles", "forgotten"]), SHOWS_ALL = new Set<KindName>(["spheres", "shells", "galaxy", "tree", "quiet", "candles", "clock", "calendar", "ranks", "forgotten"]);
export function SightPanel({ told, onOver, cast, shut, flip }: { cast: Cast; told: { ask: string; answer: string }; onOver: (of: Set<number> | null) => void; shut: boolean; flip: () => void }) {
  const form = useSlider(useApp((a) => a.sight.mix), (mix) => setSight({ mix }));
  const s = useApp((a) => a.sight), plain = useApp((a) => a.brain)!, all = useApp((a) => a.server!.folders), big = useGroups(), brain = big?.brain ?? plain, folders = big?.folders ?? all, filter = useApp((a) => a.view.filter), look = useApp((a) => a.look);
  const kind = kindOf(s.kind), bolt = useCast(cast);
  const ids = useMemo(() => { const m = matcher(plain, filter); return plain.ids.map((_, i) => i).filter((i) => !m || m(i)); }, [plain, filter]);
  const axes = useMemo(() => axesOf(brain, ids, s), [brain, ids, s]);
  const key = useMemo(() => tinting(brain, folders, s.tint), [brain, folders, s.tint, look.palette, look.one, look.own, look.vivid]);
  const show = (patch: Partial<Sight>) => setSight({ ...patch, ...(s.mix < 0.5 && { mix: 1 }) });
  const axis = (which: "first" | "then") => {
    const spec = kind[which], dim = axes[which];
    if (!spec) return null;
    const order = which === "first" ? "firstOrder" : "thenOrder";
    return (
      <>
        <Choose label={tr(spec[0])} value={dim ?? spec[1] as Dim} of={DIMS.map((d) => [d, name(d)] as const)} set={(d) => show({ [which]: d, merge: [] })} />
        <Choose label={tr("Order")} value={axes[order]} of={ORDERS} set={(o) => show({ [order]: o })} />
      </>
    );
  };
  const pick = (k: KindName) => show({ kind: k, first: "", then: "", firstOrder: "", thenOrder: "", merge: [] });
  const name = (d: Dim) => (d === "folder" && big ? tr("Big folder") : DIM_NAMES[d]);
  const foldDims = [kind.first && axes.first, kind.then && axes.then].filter((d, i, l): d is Dim => !!d && l.indexOf(d) === i);
  return (
    <aside className={`side sight ${shut ? "shut" : ""}`} aria-label="specksight">
      <header>
        <h2>{rich("speck<0>sight</0>", [(x) => <span style={{ color: "var(--one, #4aa5ff)" }}>{x}</span>])}</h2>
        <button className="quiet icon" aria-label={shut ? tr("Expand") : tr("Collapse")} aria-expanded={!shut} onClick={flip}><svg width="11" height="7" viewBox="0 0 11 7" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M1 6l4.5-4.5L10 6" /></svg></button>
        <button className="quiet icon" aria-label={tr("Close specksight")} onClick={() => setSight({ on: false })}><X /></button>
      </header>
      <div className="fold" inert={shut}>
        <div className="side-body">
          <h3>{tr("Look")}</h3>
          <label className="ends"><span>{tr("Anatomy")}</span><input type="range" min="0" max="1" step="0.01" aria-label={tr("From anatomy to specksight")} {...form} /><span>{tr("specksight")}</span></label>
          {s.mix < 0.5 ? <Anatomy /> : (
            <>
              <Choices label={tr("2D or 3D")} value={s.flat ? "2" : "3"} of={[["2", "2D"], ["3", "3D"]]} set={(v) => show({ flat: v === "2" })} />
              <Kinds label={tr("Forms")} of={FORM_KINDS} value={s.kind} set={pick} />
              <Kinds label={tr("Answers")} of={ANSWERS} value={s.kind} set={pick} />
              <Answer {...told} />
              <div style={{ height: 8 }} />
              {!NO_COUNTS.has(s.kind) && <Toggle label={tr("Counts")} on={s.counts} set={(counts) => show({ counts })} />}
                {(kind.first || kind.then) && (
                  <>
                    <h3>{tr("Axes")}</h3>
                    {axis("first")}{axis("then")}
                    {kind.first && kind.then && axes.first && axes.then && <button className="link small" onClick={() => show({ first: axes.then!, then: axes.first!, firstOrder: axes.thenOrder, thenOrder: axes.firstOrder })}>{tr("Swap {0} and {1}", kind.first[0].toLowerCase(), kind.then[0].toLowerCase())}</button>}
                  </>
                )}
              {!SHOWS_ALL.has(s.kind) && <Choose label={tr("Keep")} value={String(s.keep)} of={[["6", tr("Largest 6")], ["12", tr("Largest 12")], ["24", tr("Largest 24")], ["0", tr("All of them")]]} set={(k) => setSight({ keep: +k })} />}
            </>
          )}
          <h3>{tr("Layout")}</h3>
          {s.mix < 1 && <>
            <Choose label={tr("Order")} value={s.newest ? "new" : "old"} of={[["old", tr("Oldest first")], ["new", tr("Newest first")]]} set={(v) => setSight({ newest: v === "new" })} />
            <Toggle label={tr("Split")} on={s.split} set={(split) => setSight({ split })} />
          </>}
          <Toggle label={tr("Hide unsorted")} on={!s.unsorted} set={(v) => setSight({ unsorted: !v })} />
          <h3>{tr("What shows")}</h3>
          <Choose label={tr("Colour")} value={s.tint} of={(["folder", "year", "month", "weekday", "hour", "source", "speaker"] as Tint[]).map((d) => [d, name(d)] as const)} set={(tint) => setSight({ tint })} />
          <Knob label={tr("Colour strength")} k="vivid" />
          <div className="legend">
            {key.keys.slice(0, 24).map((k, i) => {
              const f = s.tint === "folder" ? folders.find((x) => x.name === k.label) : undefined;
              return <button key={k.label} {...bolt((e) => key.of[e] === i)} onMouseEnter={() => onOver(new Set(brain.ids.map((_, e) => e).filter((e) => key.of[e] === i)))} onMouseLeave={() => onOver(null)} onClick={() => { onOver(null); if (!f) return;
                const ids = big?.of.get(f.id) ?? [f.id], on = String(get().view.filter.folders) === String(ids);
                filterBy({ ...filter, folders: on ? undefined : ids, label: on || !big ? undefined : f.name }); }}><Dot color={k.color} /><span className="name">{k.label}</span></button>;
            })}
          </div>
          <Choose label={tr("Size")} value={s.size} of={[["even", tr("All the same")], ["length", tr("Length")], ["recent", tr("Newer is larger")]]} set={(size) => setSight({ size })} />
          <Choose label={tr("Filter")} value={s.only} of={[["", tr("None")], ["me", tr("My words")], ["ai", tr("AI words")], ["other", tr("Other people")]]} set={(only) => setSight({ only })} />
          <Style />
          {s.mix >= 0.5 && foldDims.map((d) => <Fold key={d} dim={d} of={valuesOf(brain, folders, ids, d)} merge={s.merge} />)}
        </div>
      </div>
    </aside>
  );
}
export const Answer = ({ ask, answer }: { ask: string; answer: string }) => <div className="answer" aria-live="polite"><i>{tr(Object.values(KINDS).find((k) => k.ask === ask)?.name ?? "")}</i><p>{tr(ask)}</p><b>{answer}</b></div>;

/** Which project is which organ, in a line. */
function Organs() {
  const at = useTenants(), who = at ? [...new Set(Object.values(at))] : [], is = (f: { id: number; name: string }) => { const organ = ORGANS.find((o) => at![o].id === f.id)!, name = small(PARTS.find((p) => p.key === organ)!.name); return /s$/.test(organ) || organ === "gut" ? tr("{0} are {1}¦lungs are Kitchen (a project)", name, f.name) : tr("{0} is {1}¦heart is Kitchen (a project)", name, f.name); };
  if (!who.length) return null;
  const [a, b] = who, more = who.length - 2, line = !b ? tr("Every organ is {0}.", a.name) : more > 0 ? tr("{0}, {1}, and {2} more.", is(a), is(b), more) : tr("{0} and {1}.", is(a), is(b));
  return <p className="small soft organs-are">{line[0].toUpperCase() + line.slice(1)} {!!b && <button className="link" title={tr("Go by how large your projects are today")} onClick={dealOrgans}>{tr("Share them out again")}</button>}</p>;
}
/** Every project under its big folder. Each one can be moved. */
function Sorter() {
  const folders = useApp((a) => a.server!.folders), map = useApp((a) => a.server!.groups), big = useGroups()!;
  const [own, setOwn] = useState<{ id: number; name: string } | null>(null);
  const names = groupNames(map);
  const save = () => { if (own?.name.trim()) setGroup(own.id, own.name.trim()); setOwn(null); };
  return (
    <>
      <div className="sorter">
        {big.folders.map((g) => (
          <details key={g.name}>
            <summary><Dot color={g.color} /><span>{g.name}</span><em>{num(g.count)}</em></summary>
            <ul>
              {folders.filter((f) => f.count && homeOf(map, f.id) === big.key.get(g.id)).map((f) => (
                <li key={f.id}>
                  {own?.id === f.id
                    ? <input autoFocus value={own.name} placeholder={tr("Name the folder")} aria-label={tr("New big folder for {0}", f.name)} onChange={(e) => setOwn({ id: f.id, name: e.target.value })} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") save(); else if (e.key === "Escape") { e.stopPropagation(); setOwn(null); } }} />
                    : <><span title={f.name}>{f.name}</span><Select aria-label={tr("Big folder for {0}", f.name)} value={big.key.get(g.id)!} onPick={(v) => (v === "+" ? setOwn({ id: f.id, name: "" }) : setGroup(f.id, v))}>{names.map((n) => <option key={n} value={n}>{calledIn(map, n)}</option>)}<option value="+">{tr("New big folder…")}</option></Select></>}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </>
  );
}

function Fold({ dim, of, merge }: { dim: Dim; of: { key: unknown; label: string; n: number }[]; merge: string[] }) {
  if (of.length < 3) return null;
  return (
    <details>
      <summary>{tr("Merge and fold: {0}", DIM_NAMES[dim].toLowerCase())}</summary>
      <p className="small soft">{tr("Tick two or more to draw them as one.")}</p>
      <ul>{of.slice(0, 300).map((v) => { const id = `${dim}:${v.key}`, on = merge.includes(id); return <li key={id}><label><input type="checkbox" checked={on} onChange={() => setSight({ merge: on ? merge.filter((m) => m !== id) : [...merge, id] })} /><span>{v.label}</span><em>{num(v.n)}</em></label></li>; })}</ul>
    </details>
  );
}

type Step = { title: string; text: string; at: React.CSSProperties };
/** On the phone each step lies as wide as the screen, next to what it is about. */
const LOW = { left: 16, right: 16, bottom: 138 };
const PHONE_STEPS: Step[] = [
  { title: tr("Every dot is something you said"), text: tr("Each message, note or thought is one dot. Its colour is the project it belongs to. Tap one to open it."), at: LOW },
  { title: tr("Projects"), text: tr("Tap a project to see only its dots. Tap it again to see everything."), at: LOW },
  { title: tr("Time"), text: tr("Each bar is a week. Drag across a few to look at just that stretch."), at: LOW },
  { title: tr("Make it yours"), text: tr("The button with the sliders opens the View menu. Turn on specksight there to pick a shape, a graph and every colour."), at: { left: 16, right: 16, top: 72 } },
  { title: tr("Everything else"), text: tr("Write a note, ask your AI, or press More to sync with your computer and look for updates."), at: { left: 16, right: 16, bottom: 14 } },
];
const STEPS: Step[] = PHONE ? PHONE_STEPS : [
  { title: tr("Every dot is something you said"), text: tr("Each message, note or thought is one dot. Its colour is the project it belongs to. Rest the pointer on one to read it, click it to open it."), at: { left: "50%", top: "42%", transform: tr("translate(-50%, -50%)") } },
  { title: tr("Projects"), text: tr("Point at a project to see only its dots. Click it to stay on it."), at: { left: 246, bottom: 120 } },
  { title: tr("Time"), text: tr("Each bar is a week. Drag across a few to look at just that stretch."), at: { left: "50%", bottom: 100, transform: "translateX(-50%)" } },
  { title: tr("Make it yours"), text: tr("This button opens the View menu. Turn on specksight there to pick a shape, a graph and every colour."), at: { right: 64, top: 18 } },
  { title: tr("Spaces"), text: tr("Click the name in the top left corner to step through your spaces. Each one shows only its own projects."), at: { left: 14, top: 14 } },
];
export function Tour() {
  const at = useApp((a) => a.tour);
  const s = STEPS[at - 1];
  if (!s) return null;
  const last = at === STEPS.length;
  return (
    <div className="tour" style={s.at} role="dialog" aria-label={tr("Walkthrough")}>
      <h2>{s.title}</h2><p>{s.text}</p>
      <div className="row"><span className="soft">{tr("{0} of {1}", at, STEPS.length)}</span><span className="row">{!last && <button className="quiet" onClick={() => set({ tour: 0 })}>{tr("Skip")}</button>}<button className="solid" autoFocus onClick={() => set({ tour: last ? 0 : at + 1 })}>{last ? tr("Done") : tr("Next")}</button></span></div>
    </div>
  );
}
