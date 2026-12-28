import { type Cast, useCast } from "./cast.ts";
import { useMemo, useState } from "react";
import { COLORS, colorOf } from "../../shared/palette.ts";
import { passes } from "../../shared/table.ts";
import { api, fail, filterBy, nameGroup, num, run, setBig, useApp, useGroups } from "./store.ts";
import type { Folder } from "./store.ts";
import { Dot, Popover } from "./ui.tsx";

function Edit({ f, close }: { f: Folder; close: () => void }) {
  const folders = useApp((a) => a.server!.folders);
  const [name, setName] = useState(f.name);
  const save = () => { if (name.trim() && name.trim() !== f.name) void run("rename_folder", { folder: f.name, name: name.trim() }); close(); };
  return (
    <Popover close={close} className="edit-folder">
      <label>Name<input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} /></label>
      <div className="swatches" role="group" aria-label="Colour">
        {COLORS.map((_, i) => <button key={i} aria-label={`Colour ${i + 1}`} aria-pressed={f.color === i} style={{ background: colorOf(i) }} onClick={() => api("folder", { id: f.id, color: i }).catch(fail)} />)}
      </div>
      {folders.length > 1 && (
        <label>Same project as
          <select value="" onChange={(e) => { void run("merge_folders", { from: f.name, into: e.target.value }); close(); }}>
            <option value="" disabled>Choose a folder</option>
            {folders.filter((o) => o.id !== f.id).map((o) => <option key={o.id}>{o.name}</option>)}
          </select>
        </label>
      )}
      <button className="solid" onClick={save}>Save</button>
    </Popover>
  );
}

/** A big folder's name, and what is in it. */
function EditBig({ name, from, holds, close }: { name: string; from: string; holds: string[]; close: () => void }) {
  const [to, setTo] = useState(name);
  const save = () => { if (to.trim() && to.trim() !== name) nameGroup(from, to.trim()); close(); };
  return (
    <Popover close={close} className="edit-folder">
      <label>Name<input autoFocus value={to} onChange={(e) => setTo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} /></label>
      <p className="small soft">Holds {holds.slice(0, 6).join(", ")}{holds.length > 6 ? ` and ${holds.length - 6} more` : ""}. Move projects under Big folders in the View menu.</p>
      <button className="solid" onClick={save}>Save</button>
    </Popover>
  );
}

/** In a small window the list folds into one line, so it does not lie on the brain. */
export function FolderKey({ onOver, cast, fold = false }: { onOver?: (id: number | null) => void; cast?: Cast; fold?: boolean }) {
  const bolt = useCast(cast);
  const [unfolded, setUnfolded] = useState(false);
  const folders = useApp((a) => a.server!.folders);
  const big = useGroups(), own = useApp((a) => a.brain)!, brain = big?.brain ?? own;
  const filter = useApp((a) => a.view.filter);
  const [edit, setEdit] = useState<number | null>(null);
  const until = useApp((a) => a.past?.t ?? Infinity);
  const [all, setAll] = useState(false);
  const counts = useMemo(() => {
    const f = { ...filter, folders: undefined };
    const ids = filter.ids ? new Set(filter.ids) : null;
    const m = new Map<number, number>();
    brain.ids.forEach((_, i) => { if (brain.ts[i] <= until && passes(brain, i, f, ids)) m.set(brain.folder[i], (m.get(brain.folder[i]) ?? 0) + 1); });
    return m;
  }, [brain, filter, until]);
  const space = useApp((a) => a.space);
  const held = useMemo(() => new Set(brain.folder), [brain]);
  const loose = held.has(0);
  const list = [...(big?.folders ?? folders).filter((f) => f.count && (space === "all" || held.has(f.id))), ...(loose ? [{ id: 0, name: "Unsorted", color: -1, count: 0, aliases: [] } as Folder] : [])];
  const LIMIT = 10;
  const shown = all || list.length <= LIMIT + 1 ? list : list.slice(0, LIMIT);
  // A group stands for all the projects in it.
  const inside = (id: number) => big?.of.get(id) ?? [id], held1 = filter.folders ?? [];
  const picked = big ? list.map((f) => f.id).filter((id) => inside(id).every((x) => held1.includes(x))) : held1;
  const pick = (id: number, many: boolean) => {
    const next = many ? (picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]) : picked.length === 1 && picked[0] === id ? [] : [id];
    filterBy({ ...filter, folders: next.length ? next.flatMap(inside) : undefined, label: big && next.length ? next.map((x) => list.find((f) => f.id === x)?.name).join(" and ") : undefined });
  };
  if (fold && !unfolded) return <div className="key folded"><button onClick={() => setUnfolded(true)} aria-expanded={false}>{big ? "Big folders" : "Projects"}<span>{list.length}</span></button></div>;
  return (
    <div className="key" onMouseLeave={() => onOver?.(null)}>
      <h2>{big ? "Big folders" : "Projects"} <button className="link" title={big ? "Show every project on its own" : "Gather the projects into a few big folders"} onClick={() => { onOver?.(null); setEdit(null); setBig(!big); }}>{big ? "Show every project" : "Big folders"}</button></h2>
      <ul className={all ? "all" : ""}>
        {shown.map((f) => (
          <li key={f.id} className={picked.length && !picked.includes(f.id) ? "off" : ""}>
            <button {...bolt((i) => brain.folder[i] === f.id)} aria-pressed={picked.includes(f.id)} onMouseEnter={() => onOver?.(f.id)} onFocus={() => onOver?.(null)} onClick={(e) => { onOver?.(null); pick(f.id, e.ctrlKey || e.metaKey || e.shiftKey); }}>
              <Dot color={f.color} size={9} /><span className="name">{f.name}</span><span className="n">{num(counts.get(f.id) ?? 0)}</span>
            </button>
            {f.id > 0 && <button className="more" aria-label={`Change ${f.name}`} onClick={() => setEdit(edit === f.id ? null : f.id)}><svg width="14" height="4"><g fill="currentColor"><circle cx="2" cy="2" r="1.3" /><circle cx="7" cy="2" r="1.3" /><circle cx="12" cy="2" r="1.3" /></g></svg></button>}
            {f.id === 0 && <button className="more text" onClick={() => void run("tidy_folders")}>File them</button>}
            {edit === f.id && (big ? <EditBig name={f.name} from={big.key.get(f.id)!} holds={folders.filter((x) => x.count && inside(f.id).includes(x.id)).map((x) => x.name)} close={() => setEdit(null)} /> : <Edit f={f} close={() => setEdit(null)} />)}
          </li>
        ))}
      </ul>
      {list.length > LIMIT + 1 && <button className="quiet" onClick={() => setAll(!all)}>{all ? "Show fewer" : `${list.length - LIMIT} more`}</button>}
      {fold && <button className="quiet" onClick={() => setUnfolded(false)}>Close</button>}
    </div>
  );
}
