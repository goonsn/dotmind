import { LANGS, type Lang, lang, tr } from "../../shared/lang.ts";
import { api, fail } from "./store.ts";
import { Select } from "./ui.tsx";

/** Which language everything is in, the answers of your AI too. Every language is written in itself. The page starts again once it is kept. */
export const Language = () => (
  <label className="set language"><span>{tr("Language")}</span>
    <Select value={lang} onPick={(to) => api("setting", { key: "language", value: to as Lang }).catch(fail)}>{Object.entries(LANGS).map(([id, name]) => <option key={id} value={id} lang={id}>{name}</option>)}</Select>
  </label>
);
