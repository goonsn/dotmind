import { useEffect, useRef } from "react";
import type { HandedFile } from "../../shared/handed.ts";
import { useSheet } from "./pull.ts";
import { openQuick } from "./quick.tsx";
import { get, set, toast, useApp } from "./store.ts";
import { type Lost, take } from "./views/files.tsx";
import { tr } from "../../shared/lang.ts";

/** All of it is held in memory on the way in. */
const MOST = 300e6;
async function bring(list: HandedFile[]) {
  set({ handed: [] });
  toast(list.length === 1 ? tr("Reading {0}", list[0].name) : tr("Reading {0} files", list.length));
  const files: File[] = [], lost: Lost[] = [];
  for (const f of list) {
    try {
      if (f.size > MOST) throw new Error(tr("is too big to be shared. Choose it on the page Add"));
      const r = await fetch(f.at);
      if (!r.ok) throw new Error(tr("could not be opened. Share it again"));
      files.push(new File([await r.blob()], f.name));
    } catch (e) { lost.push({ name: f.name, why: e instanceof TypeError ? tr("could not be opened. Share it again") : (e as Error).message }); }
  }
  await take(files, lost);
}

/** What comes from the Share button of other apps on the phone. Words go into the box for a thought, files are asked about. */
export function HandedOver() {
  const ready = useApp((a) => !!a.server && !a.intro), list = useApp((a) => a.handed), box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!ready) return;
    const look = () => {
      const all = window.dotmindPhone?.handed() ?? [], words = all.map((h) => h.words).filter(Boolean).join("\n\n"), files = all.flatMap((h) => h.files);
      if (files.length) set({ handed: [...get().handed, ...files] });
      if (words) openQuick({ text: words });
    };
    look(); addEventListener("handed", look); return () => removeEventListener("handed", look);
  }, [ready]);
  const no = () => set({ handed: [] }), quick = useApp((a) => a.quick > 0), on = list.length > 0 && !quick;
  useSheet(box, no, { on });
  if (!on) return null;
  return (
    <>
      <button className="shade bare" aria-label={tr("Not now")} onClick={no} />
      <section className="sheet-up handed" role="dialog" aria-label={tr("Bring in what you shared")} ref={box}>
        <h2>{list.length === 1 ? tr("Bring this file in?") : tr("Bring these {0} files in?", list.length)}</h2>
        <ul>{list.slice(0, 4).map((f) => <li key={f.at}>{f.name}</li>)}{list.length > 4 && <li>{tr("and {0} more", list.length - 4)}</li>}</ul>
        <p>{tr("What is in there becomes dots in your brain. You can take it out again on the page Add.")}</p>
        <div className="handed-does"><button onClick={no}>{tr("Not now")}</button><button className="solid" onClick={() => void bring(list)}>{tr("Bring in")}</button></div>
      </section>
    </>
  );
}
