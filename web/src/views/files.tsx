import { type ReactNode, useRef, useState } from "react";
import { count, refresh, toast } from "../store.ts";
import { PHONE } from "../device.ts";
import { isOneFile } from "../one-file.tsx";

/** Reading files the person drops or picks, the same way on every page that takes them. */
export function useFiles(): { reading: string; pack: File | undefined; setPack: (f?: File) => void; take: (all: FileList | File[]) => Promise<number>; choose: () => void; input: ReactNode } {
  const [reading, setReading] = useState(""), [pack, setPack] = useState<File>(), files = useRef<HTMLInputElement>(null);
  const take = async (all: FileList | File[]) => {
    const list = [...all].filter((f) => !isOneFile(f)), whole = [...all].find(isOneFile);
    if (whole) setPack(whole);
    if (!list.length) return 0;
    let kept = 0, bad = "", parts = false;
    for (const f of list) {
      setReading(f.name);
      try {
        const r = await fetch(`/api/file?name=${encodeURIComponent(f.name)}&ts=${f.lastModified}`, { method: "POST", headers: { "x-dotmind": "1", "x-from": encodeURIComponent(window.desktop?.pathOf(f) ?? "") }, body: f });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        parts ||= !!j.links;
        kept += typeof j === "number" ? j : j.kept ?? 0;
      } catch (e) { bad = `${f.name}: ${(e as Error).message}`; }
    }
    setReading("");
    toast(bad || (parts && !kept ? "That is Claude's list of links. Step 4 now has the one with your chats." : kept ? `${count(kept)} came in` : "Everything in there was already in your record."));
    void refresh();
    return kept;
  };
  const input = <input ref={files} type="file" multiple hidden accept={PHONE ? undefined : ".zip,.json,.html,.md,.txt,.mindspeck,.dotmind"} onChange={(e) => { if (e.target.files?.length) void take(e.target.files); e.target.value = ""; }} />;
  return { reading, pack, setPack, take, choose: () => files.current!.click(), input };
}
