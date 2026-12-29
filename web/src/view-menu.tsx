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
import { Dot, Select, useFocusIn, Together } from "./ui.tsx";
import { api, dealOrgans, fail, filterBy, get, matcher, num, resetView, set, setBig, setGroup, setLook, setSight, useApp, useGroups, useTenants } from "./store.ts";

const X = () => <svg width="11" height="11" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg>;


/** Three lines with a knob on each. Opens the view menu. */
export function SlidersButton() {
  const on = useApp((a) => a.viewMenu);
  return (
    <button className="sliders" aria-label="View settings" title="View settings" aria-expanded={on} onClick={() => set({ viewMenu: !on })}>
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
    <aside className="side view-menu" ref={box} tabIndex={-1} aria-label="View settings">
      <header><h2>View</h2><button className="quiet icon" aria-label="Close view settings" onClick={() => set({ viewMenu: false })}><X /></button></header>
      <div className="side-body">
        <Toggle label="specksight" on={sight.on} set={(on) => { setSight({ on }); set({ shut: false, ...(PHONE && on && { viewMenu: false }) }); }} />
        {!sight.on && sight.mix > 0.5 && <button className="link" onClick={() => setSight({ mix: 0 })}>Back to anatomy</button>}
        <h3>Dots</h3>
        <Knob label="Dot size" k="dotSize" />
        <h3>Lines</h3>
        <Toggle label="Show every line" on={look.links} set={(links) => setLook({ links })} />
        {look.links && (sight.mix > 0.5 && (sight.kind === "wheel" || !kindOf(sight.kind).form)
          ? <p className="small soft">{sight.kind === "wheel" ? "The wheel already draws its own lines. You see these in the brain and the other forms." : "You see these in the brain and the forms, not on a chart."}</p>
          : <><Choices three label="Drawn as" value={look.linkStyle} of={Object.entries(LINKS) as [LinkStyle, string][]} set={(linkStyle) => setLook({ linkStyle })} /><Knob label="Brightness" k="linkFaint" />{look.linkStyle === "dots" && <Knob label="How many" k="linkMany" />}</>)}
        <Toggle label={PHONE ? "Show when touching" : "Show when hovering"} on={look.ties} set={(ties) => setLook({ ties })} />
        <DataColours />
        <h3>Projects</h3>
        <Toggle label="Colours slowly shift" on={look.drift} set={(drift) => setLook({ drift })} />
        {drifting(look) && <Knob label="Shift speed" k="shift" />}
        <Toggle label="Mix projects together" on={look.mixed && !look.names} set={(mixed) => setLook({ mixed, ...(mixed && { names: false }) })} />
        <Organs />
        <Toggle label="Show names" on={named} set={(on) => setLook(on ? { tags: true, names: !small } : { tags: false, names: false })} />
        {named && small && sight.mix <= 0.5 && <Choices label="Names of" value={look.names ? "projects" : "small"} of={[["small", look.body === "grown" ? "Organs" : "Topics"], ["projects", "Projects"]]} set={(of) => setLook({ tags: true, names: of === "projects" })} />}
        <Grouping />
        {sight.mode === "groups" && <Sorter />}
        {more && (
          <>
            <h3>Show</h3>
            <Toggle label="Your notes" on={sight.notes} set={(notes) => setSight({ notes })} />
            <Toggle label="Chats and files" on={sight.record} set={(record) => setSight({ record })} />
            <Toggle label="Today" on={look.today} set={(today) => setLook({ today })} />
            <h3>Motion</h3>
            <Toggle label="Turning" on={look.turning} set={(turning) => setLook({ turning })} />
            {look.turning && <Slide label="Rotation speed" value={look.spin} range={RANGES.spin} set={(spin) => setLook({ spin })} />}
            {!(look.body === "nerves" && sight.mix <= 0.5) && <Toggle label="Limit rotation" on={look.limit} set={(limit) => setLook({ limit })} />}
            <h3>Sound</h3>
            <Toggle label="Sound effects" on={look.sounds} set={(sounds) => setLook({ sounds })} />
            <Drop open={look.sounds}><Knob label="Volume" k="soundLoud" /></Drop>
          </>
        )}
        <button className="link" style={{ marginTop: 12 }} aria-expanded={more} onClick={fold}>{more ? "Fewer options" : "More options"}</button>
      </div>
      {more && (
        <footer>
          {some && <button className="link" onClick={takePicture}>Save as picture</button>}
          {some && <button className="link" title={PHONE ? undefined : "H does the same"} onClick={() => aloneWith(true)}>Only the brain</button>}
          {some && <button className="link" onClick={() => set({ tour: 1, viewMenu: false, shut: true })}>Walkthrough</button>}
          <button className="link" onClick={() => api("setting", { key: "sample", value: sample ? "off" : "on" }).catch(fail)}>{sample ? "Go to my record" : "Show the sample"}</button>
          <button className="link" onClick={resetView}>Reset</button>
        </footer>
      )}
    </aside>
  );
}

/** Every project on its own, or a few big folders. */
function Grouping() {
  const big = useApp((a) => a.sight.mode === "groups");
  return <Choices label="Projects" value={big ? "big" : "all"} of={[["all", "Every project"], ["big", "Big folders"]]} set={(v) => setBig(v === "big")} />;
}
/** The colours of the dots: a ready set, or everything in shades of one colour. */
function DataColours() {
  const look = useApp((a) => a.look);
  const row = (key: string, name: string, strip: string[], on: boolean, pick: () => void) => (
    <button key={key} aria-pressed={on} onClick={pick}><span>{name}</span><span className="strip-of" aria-hidden="true">{strip.map((c, i) => <i key={i} style={{ background: soften(c, look.vivid) }} />)}</span></button>
  );
  return (
    <>
      <h3>Data colours</h3>
      <Together className="palettes" aria-label="Data colours">
        {(Object.keys(PALETTES) as PaletteName[]).map((k) => row(k, k === "dotmind" ? "Default" : k[0].toUpperCase() + k.slice(1), stripOf(k), !look.one && look.palette === k, () => setLook({ palette: k, own: {}, one: "" })))}
        {row("one", "One colour", stripOf("dotmind", look.one || ONES[0][1]), !!look.one, () => setLook({ one: look.one || ONES[0][1] }))}
      </Together>
      {look.one && (
        <>
          <Together className="ones" aria-label="The one colour">{ONES.map(([name, c]) => <button key={c} title={name} aria-label={name} aria-pressed={c === look.one} style={{ background: c }} onClick={() => setLook({ one: c })} />)}</Together>
          <Colour label="Any other colour" value={look.one} set={(one) => setLook({ one })} />
          <Toggle label="Lines and shapes too" on={look.oneAll} set={(oneAll) => setLook({ oneAll })} />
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
      <h3 className="named">Forms<span>{BODIES[at ?? look.body]}</span></h3>
      <Together className="choices kinds shapes" aria-label="Forms" onMouseLeave={() => setAt(null)}>
        {(Object.entries(BODIES) as [BodyName, string][]).map(([k, name]) => <button key={k} title={name} aria-label={name} aria-pressed={k === look.body} onPointerEnter={() => { setAt(k); rest.current = window.setTimeout(() => ahead.of?.(k), 70); }} onPointerLeave={() => clearTimeout(rest.current)} onFocus={() => setAt(k)} onBlur={() => setAt(null)} onClick={() => { setLook({ body: k, ...(["nerves", "spine", "eye", "lungs"].includes(k) && { limit: true }) }); setSight({ mix: 0 }); set({ picked: get().picked + 1 }); }}><BodyIcon of={k} /></button>)}
      </Together>
      {look.body === "brain" && <><div style={{ height: 6 }} /><Toggle label="Brain stem" on={look.stem} set={(stem) => setLook({ stem })} /></>}
      {(look.body === "eye" || inEye) && <><div style={{ height: 6 }} /><Toggle label={PHONE ? "Looks at your finger" : "Looks at your mouse"} on={look.follow} set={(follow) => setLook({ follow })} /><Toggle label="Pupil reacts to light" on={look.pupil} set={(pupil) => setLook({ pupil })} /></>}
      {look.body === "skeleton" && <><div style={{ height: 6 }} /><Toggle label="Points to grab" on={look.grab} set={(grab) => setLook({ grab })} /></>}
      {look.body === "nerves" && <><div style={{ height: 6 }} /><Toggle label="Notes all over the back" on={look.back} set={(back) => setLook({ back })} /></>}
      {look.body === "grown" && <><div style={{ height: 6 }} /><Toggle label="Whole body now" on={look.whole} set={(whole) => setLook({ whole })} /><p className="small">{look.whole ? "Every bone and organ holds some of your notes. Click one to go in, or zoom in to open single notes." : "Chats fill the brain. Notes and files fill the stem and the spine. When one is full, a skeleton grows around them, and then its organs."}</p></>}
      {look.body !== "brain" && (
        <>
          {hearts && <><h3>Heart</h3><Toggle label="Real heartbeat" on={look.heartbeat} set={(heartbeat) => setLook({ heartbeat })} /><Drop open={look.heartbeat}><Knob label="Beats a minute" k="heartRate" show={String(Math.round(look.heartRate))} /><Toggle label="Faster on busy days" on={look.busy} set={(busy) => setLook({ busy })} /><div className="set"><span>Sound</span><Choices label="Heartbeat sound" value={look.heartSound ? "on" : "off"} of={[["on", "Enabled"], ["off", "Disabled"]]} set={(v) => setLook({ heartSound: v === "on" })} /></div><Drop open={look.heartSound}><Knob label="Volume" k="heartLoud" /></Drop></Drop></>}
          <h3>{pulses ? "Nerves" : "Detail"}</h3>
          {pulses && <Toggle label="Pulses" on={look.pulse} set={(pulse) => setLook({ pulse })} />}
          {pulses && look.pulse && <Knob label="Pulse speed" k="pulseSpeed" />}
          {pulses && look.pulse && <Knob label="Time between" k="pulseEvery" show={`${look.pulseEvery.toFixed(1)} s`} />}
          <Knob label="Brightness" k="nerveFaint" />
          <Knob label="Thickness" k="nerveWidth" />
          {strings && <Choose label="Drawn as" value={look.nerveStyle} of={[["dots", "Strings of dots"], ["lines", "Smooth lines"]]} set={(nerveStyle) => setLook({ nerveStyle })} />}
        </>
      )}
      {(REAL.includes(look.body) || needs(look.body).includes("folds")) && <p className="small soft" style={{ marginTop: 14 }}>Made from BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.</p>}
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
        <summary>Dots</summary>
        <Choose label="Drawn as" value={look.dotForm} of={Object.entries(FORMS) as [DotForm, string][]} set={(dotForm) => setLook({ dotForm })} />
        <Knob label="Glow" k="glow" /><Knob label="Depth" k="depth" />{!["brain", "spine", "nerves", "grown"].includes(look.body) && <Knob label="Empty dots" k="spare" />}<Knob label="Breathing" k="breathe" />
      </details>
      <details>
        <summary>Theme</summary>
        <Choices label="Theme" value={same} of={Object.entries(THEMES).map(([k, t]) => [k, <><i className="chip-color" style={{ background: t.page, boxShadow: `inset -4px 0 0 ${t.mark}` }} />{k}</>] as const)} set={(k) => setLook({ ...THEMES[k], one: "" })} />
        <div style={{ height: 6 }} />
        <Colour label="Background" value={look.page} set={(page) => setLook({ page })} />
        <Colour label="Menu" value={look.menu} set={(menu) => setLook({ menu })} />
        <Colour label="Chat" value={look.chat} set={(chat) => setLook({ chat })} />
        <Colour label="Text" value={look.text} auto={auto} set={(text) => setLook({ text })} />
        {!(look.one && look.oneAll) && <><Colour label="Borders" value={look.lines} auto={auto} set={(lines) => setLook({ lines })} />
        <Colour label="Page marker" value={look.mark} set={(mark) => setLook({ mark })} />
        <Colour label="Nerves" value={look.nerveColor} auto={auto} set={(nerveColor) => setLook({ nerveColor })} />
        <Colour label="Pulse" value={look.pulseColor} auto={auto} set={(pulseColor) => setLook({ pulseColor })} /></>}
      </details>
      <details>
        <summary>Project colours</summary>
        <Knob label="Colour strength" k="vivid" />
        {!look.one && <>
        {folders.filter((f) => f.count).slice(0, 30).map((f) => <Colour key={f.id} label={f.name} value={colorOf(f.color)} set={(c) => setLook({ own: { ...look.own, [slot(f.color, look.palette)]: c } })} />)}
        <Colour label="Unsorted" value={colorOf(-1)} set={(c) => setLook({ own: { ...look.own, "-1": c } })} />
        </>}
      </details>
    </>
  );
}
const slot = (color: number | null, p: PaletteName) => String(color == null || color < 0 ? -1 : color % PALETTES[p].length);

const DIM_NAMES: Record<Dim, string> = { folder: "Project", year: "Year", month: "Month", week: "Week", day: "Day", weekday: "Weekday", hour: "Hour", source: "Source", speaker: "Speaker", tag: "Tag" };
const ORDERS: [Order, string][] = [["count", "Largest first"], ["date", "Date"], ["name", "Name"]];
const picks = (form: boolean) => (Object.keys(KINDS) as KindName[]).filter((k) => !!kindOf(k).form === form).map((k) => [k, KINDS[k].name] as const);
const FORM_KINDS = picks(true), ANSWERS = picks(false);

/** A row of small drawings to pick from. The name of the chosen one, or of the one pointed at, stands beside the heading. */
function Kinds({ label, of, value, set }: { label: string; of: typeof FORM_KINDS; value: KindName; set: (k: KindName) => void }) {
  const [at, setAt] = useState<KindName | null>(null), shown = at ?? (of.some(([k]) => k === value) ? value : null);
  return (
    <>
      <h3 className="named">{label}<span>{shown && KINDS[shown].name}</span></h3>
      <Together className="choices kinds" aria-label={label} onMouseLeave={() => setAt(null)}>
        {of.map(([k, name]) => <button key={k} title={`${name}: ${KINDS[k].ask}`} aria-label={name} aria-pressed={k === value} onMouseEnter={() => setAt(k)} onFocus={() => setAt(k)} onBlur={() => setAt(null)} onClick={() => set(k)}><KindIcon of={k} /></button>)}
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
        <Choose label={spec[0]} value={dim ?? spec[1] as Dim} of={DIMS.map((d) => [d, name(d)] as const)} set={(d) => show({ [which]: d, merge: [] })} />
        <Choose label="Order" value={axes[order]} of={ORDERS} set={(o) => show({ [order]: o })} />
      </>
    );
  };
  const pick = (k: KindName) => show({ kind: k, first: "", then: "", firstOrder: "", thenOrder: "", merge: [] });
  const name = (d: Dim) => (d === "folder" && big ? "Big folder" : DIM_NAMES[d]);
  const foldDims = [kind.first && axes.first, kind.then && axes.then].filter((d, i, l): d is Dim => !!d && l.indexOf(d) === i);
  return (
    <aside className={`side sight ${shut ? "shut" : ""}`} aria-label="specksight">
      <header>
        <h2>speck<span style={{ color: "var(--one, #4aa5ff)" }}>sight</span></h2>
        <button className="quiet icon" aria-label={shut ? "Expand" : "Collapse"} aria-expanded={!shut} onClick={flip}><svg width="11" height="7" viewBox="0 0 11 7" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M1 6l4.5-4.5L10 6" /></svg></button>
        <button className="quiet icon" aria-label="Close specksight" onClick={() => setSight({ on: false })}><X /></button>
      </header>
      <div className="fold" inert={shut}>
        <div className="side-body">
          <h3>Look</h3>
          <label className="ends"><span>Anatomy</span><input type="range" min="0" max="1" step="0.01" aria-label="From anatomy to specksight" {...form} /><span>specksight</span></label>
          {s.mix < 0.5 ? <Anatomy /> : (
            <>
              <Choices label="2D or 3D" value={s.flat ? "2" : "3"} of={[["2", "2D"], ["3", "3D"]]} set={(v) => show({ flat: v === "2" })} />
              <Kinds label="Forms" of={FORM_KINDS} value={s.kind} set={pick} />
              <Kinds label="Answers" of={ANSWERS} value={s.kind} set={pick} />
              <Answer {...told} />
              <div style={{ height: 8 }} />
              {!NO_COUNTS.has(s.kind) && <Toggle label="Counts" on={s.counts} set={(counts) => show({ counts })} />}
                {(kind.first || kind.then) && (
                  <>
                    <h3>Axes</h3>
                    {axis("first")}{axis("then")}
                    {kind.first && kind.then && axes.first && axes.then && <button className="link small" onClick={() => show({ first: axes.then!, then: axes.first!, firstOrder: axes.thenOrder, thenOrder: axes.firstOrder })}>Swap {kind.first[0].toLowerCase()} and {kind.then[0].toLowerCase()}</button>}
                  </>
                )}
              {!SHOWS_ALL.has(s.kind) && <Choose label="Keep" value={String(s.keep)} of={[["6", "Largest 6"], ["12", "Largest 12"], ["24", "Largest 24"], ["0", "All of them"]]} set={(k) => setSight({ keep: +k })} />}
            </>
          )}
          <h3>Layout</h3>
          {s.mix < 1 && <>
            <Choose label="Order" value={s.newest ? "new" : "old"} of={[["old", "Oldest first"], ["new", "Newest first"]]} set={(v) => setSight({ newest: v === "new" })} />
            <Toggle label="Split" on={s.split} set={(split) => setSight({ split })} />
          </>}
          <Toggle label="Hide unsorted" on={!s.unsorted} set={(v) => setSight({ unsorted: !v })} />
          <h3>What shows</h3>
          <Choose label="Colour" value={s.tint} of={(["folder", "year", "month", "weekday", "hour", "source", "speaker"] as Tint[]).map((d) => [d, name(d)] as const)} set={(tint) => setSight({ tint })} />
          <Knob label="Colour strength" k="vivid" />
          <div className="legend">
            {key.keys.slice(0, 24).map((k, i) => {
              const f = s.tint === "folder" ? folders.find((x) => x.name === k.label) : undefined;
              return <button key={k.label} {...bolt((e) => key.of[e] === i)} onMouseEnter={() => onOver(new Set(brain.ids.map((_, e) => e).filter((e) => key.of[e] === i)))} onMouseLeave={() => onOver(null)} onClick={() => { onOver(null); if (!f) return;
                const ids = big?.of.get(f.id) ?? [f.id], on = String(get().view.filter.folders) === String(ids);
                filterBy({ ...filter, folders: on ? undefined : ids, label: on || !big ? undefined : f.name }); }}><Dot color={k.color} /><span className="name">{k.label}</span></button>;
            })}
          </div>
          <Choose label="Size" value={s.size} of={[["even", "All the same"], ["length", "Length"], ["recent", "Newer is larger"]]} set={(size) => setSight({ size })} />
          <Choose label="Filter" value={s.only} of={[["", "None"], ["me", "My words"], ["ai", "AI words"], ["other", "Other people"]]} set={(only) => setSight({ only })} />
          <Style />
          {s.mix >= 0.5 && foldDims.map((d) => <Fold key={d} dim={d} of={valuesOf(brain, folders, ids, d)} merge={s.merge} />)}
        </div>
      </div>
    </aside>
  );
}
export const Answer = ({ ask, answer }: { ask: string; answer: string }) => <div className="answer" aria-live="polite"><i>{Object.values(KINDS).find((k) => k.ask === ask)?.name}</i><p>{ask}</p><b>{answer}</b></div>;

/** Which project is which organ, in a line. */
function Organs() {
  const at = useTenants(), who = at ? [...new Set(Object.values(at))] : [], is = (f: { id: number }) => { const organ = ORGANS.find((o) => at![o].id === f.id)!; return `${PARTS.find((p) => p.key === organ)!.name.toLowerCase()} ${/s$/.test(organ) || organ === "gut" ? "are" : "is"}`; };
  if (!who.length) return null;
  const [a, b] = who, more = who.length - 2, line = !b ? `Every organ is ${a.name}.` : `${is(a)} ${a.name}${more > 0 ? "," : " and"} ${is(b)} ${b.name}${more > 0 ? `, and ${more} more` : ""}.`;
  return <p className="small soft organs-are">{line[0].toUpperCase() + line.slice(1)} {!!b && <button className="link" title="Go by how large your projects are today" onClick={dealOrgans}>Share them out again</button>}</p>;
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
                    ? <input autoFocus value={own.name} placeholder="Name the folder" aria-label={`New big folder for ${f.name}`} onChange={(e) => setOwn({ id: f.id, name: e.target.value })} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") save(); else if (e.key === "Escape") { e.stopPropagation(); setOwn(null); } }} />
                    : <><span title={f.name}>{f.name}</span><Select aria-label={`Big folder for ${f.name}`} value={big.key.get(g.id)!} onPick={(v) => (v === "+" ? setOwn({ id: f.id, name: "" }) : setGroup(f.id, v))}>{names.map((n) => <option key={n} value={n}>{calledIn(map, n)}</option>)}<option value="+">New big folder…</option></Select></>}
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
      <summary>Merge and fold: {DIM_NAMES[dim].toLowerCase()}</summary>
      <p className="small soft">Tick two or more to draw them as one.</p>
      <ul>{of.slice(0, 300).map((v) => { const id = `${dim}:${v.key}`, on = merge.includes(id); return <li key={id}><label><input type="checkbox" checked={on} onChange={() => setSight({ merge: on ? merge.filter((m) => m !== id) : [...merge, id] })} /><span>{v.label}</span><em>{num(v.n)}</em></label></li>; })}</ul>
    </details>
  );
}

type Step = { title: string; text: string; at: React.CSSProperties };
/** On the phone each step lies as wide as the screen, next to what it is about. */
const LOW = { left: 16, right: 16, bottom: 138 };
const PHONE_STEPS: Step[] = [
  { title: "Every dot is something you said", text: "Each message, note or thought is one dot. Its colour is the project it belongs to. Tap one to open it.", at: LOW },
  { title: "Projects", text: "Tap a project to see only its dots. Tap it again to see everything.", at: LOW },
  { title: "Time", text: "Each bar is a week. Drag across a few to look at just that stretch.", at: LOW },
  { title: "Make it yours", text: "The button with the sliders opens the View menu. Turn on specksight there to pick a shape, a graph and every colour.", at: { left: 16, right: 16, top: 72 } },
  { title: "Everything else", text: "Write a note, ask your AI, or press More to sync with your computer and look for updates.", at: { left: 16, right: 16, bottom: 14 } },
];
const STEPS: Step[] = PHONE ? PHONE_STEPS : [
  { title: "Every dot is something you said", text: "Each message, note or thought is one dot. Its colour is the project it belongs to. Rest the pointer on one to read it, click it to open it.", at: { left: "50%", top: "42%", transform: "translate(-50%, -50%)" } },
  { title: "Projects", text: "Point at a project to see only its dots. Click it to stay on it.", at: { left: 246, bottom: 120 } },
  { title: "Time", text: "Each bar is a week. Drag across a few to look at just that stretch.", at: { left: "50%", bottom: 100, transform: "translateX(-50%)" } },
  { title: "Make it yours", text: "This button opens the View menu. Turn on specksight there to pick a shape, a graph and every colour.", at: { right: 64, top: 18 } },
  { title: "Spaces", text: "Click the name in the top left corner to step through your spaces. Each one shows only its own projects.", at: { left: 14, top: 14 } },
];
export function Tour() {
  const at = useApp((a) => a.tour);
  const s = STEPS[at - 1];
  if (!s) return null;
  const last = at === STEPS.length;
  return (
    <div className="tour" style={s.at} role="dialog" aria-label="Walkthrough">
      <h2>{s.title}</h2><p>{s.text}</p>
      <div className="row"><span className="soft">{at} of {STEPS.length}</span><span className="row">{!last && <button className="quiet" onClick={() => set({ tour: 0 })}>Skip</button>}<button className="solid" autoFocus onClick={() => set({ tour: last ? 0 : at + 1 })}>{last ? "Done" : "Next"}</button></span></div>
    </div>
  );
}
