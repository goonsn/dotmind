import { tr } from "../../shared/lang.ts";
import type {} from "../../phone/shell.ts";

/** The Android app says so before the window starts. */
export const PHONE = !!window.dotmindPhone || localStorage.getItem("dotmind.phone") === "1";
export const MAC = !PHONE && navigator.platform.startsWith("Mac");
/** Looks for new versions and installs them. In a plain browser there is none. */
export const UPDATER = window.dotmindPhone?.updater ?? window.desktop;
/** What this device is called in a sentence. */
export const HERE = PHONE ? tr("phone¦this phone, the one you hold. Use the word for device here if the sentence needs one gender for both") : tr("computer¦this computer, the one you sit at. Use the word for device here if the sentence needs one gender for both");
