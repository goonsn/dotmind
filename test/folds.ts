// The app fetches the brain's folds before it draws a brain. Tests that need one read them from here.
import { readFileSync } from "node:fs";
import { keepFolds } from "../web/src/brain/shape.ts";

const file = readFileSync(new URL("../web/public/scans/folds.bin", import.meta.url));
keepFolds(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
