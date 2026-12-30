import { Fragment, type ReactNode } from "react";
import { tr } from "../../shared/lang.ts";

/** A sentence with something bold or a link in it: `<0>` is where the first of the tags goes. */
export function rich(english: string, tags: ((x: ReactNode) => ReactNode)[], ...values: unknown[]): ReactNode {
  return tr(english, ...values).split(/(<\d>[\s\S]*?<\/\d>)/).map((part, i) => { const m = part.match(/^<(\d)>([\s\S]*)<\/\d>$/); return <Fragment key={i}>{m && tags[+m[1]] ? tags[+m[1]](m[2]) : part}</Fragment>; });
}
