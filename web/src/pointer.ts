import type { Pointer } from "../../server/pointers.ts";

// On a light background the white mouse pointer of the computer gets lost. There the page shows the same pointers with black and white swapped.
// The arrow and the pointing hand come from Windows. The hands for dragging are those of Chromium, which has its own.
const png = (data: string) => `data:image/png;base64,${data}`;
const HANDS: Record<string, Pointer> = {
  grab: { x: 13, y: 13, at: [[1, png("iVBORw0KGgoAAAANSUhEUgAAACAAAAAgBAMAAACBVGfHAAAAD1BMVEUAAAAAAAD///8AAAAAAACyPKcQAAAABHRSTlMA//8Ani+vBQAAAFVJREFUeNrVz0EOwCAIBEDCD5YXwP7/kcWmiUh7aLy5tx0Voshu2KqCXnpWhC1gX1DHxAD4f6AHgAk5cgBs7sjTChIdFHfqkg66vniuvKB+X5SknJ8LYygJUq/kcR4AAAAASUVORK5CYII=")]] },
  grabbing: { x: 13, y: 13, at: [[1, png("iVBORw0KGgoAAAANSUhEUgAAACAAAAAgBAMAAACBVGfHAAAAD1BMVEUAAAAAAAD///8AAAAAAACyPKcQAAAABHRSTlMA//8Ani+vBQAAAEVJREFUeNpjYBhIoITKZVISVFJAFlAUElQUwhBAVqIoKCgohKSECSQgKISig5AAiC+ogEeACU0H1Fp0AQVUvygpMQx9AACsswZxsoVHPQAAAABJRU5ErkJggg==")]] },
};
const OWN: Record<string, string> = { arrow: "auto", hand: "pointer", grab: "grab", grabbing: "grabbing", slide: "ew-resize" };
let from: Record<string, Pointer> = {};
/** What the computer has. Until it is here, and where it has none, the usual pointers stay. */
export const havePointers = (p: Record<string, Pointer>) => { from = p; };
const css = (p: Pointer, own: string) => `image-set(${p.at.map(([k, src]) => `url("${src}") ${k}x`).join(",")}) ${p.x} ${p.y}, ${own === "auto" ? "default" : own}`;
/** The pointers for a part of the page, by how light it is there. */
export const pointers = (light: boolean) => { const all = { ...HANDS, ...from }, flip = light && from.arrow; return Object.entries(OWN).map(([k, own]) => `--p-${k}:${flip && all[k] ? css(all[k], own) : own}`).join(";"); };
