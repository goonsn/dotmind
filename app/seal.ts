/** The system's own lock for keys: on Windows it belongs to the person's sign-in, on a Mac it is the keychain. */
import { safeStorage } from "electron";

/** On Linux without a keyring the "lock" is a word everybody knows, which is none. */
const locks = () => safeStorage.isEncryptionAvailable() && (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text");

/** Answers the record's process, the only one that asks. What it can't lock or open comes back as nothing, and is never written down. */
export function sealed(m: unknown): { id: number; sealed: string | null } | null {
  const { seal, id, text } = (m ?? {}) as { seal?: string; id?: number; text?: string };
  if ((seal !== "seal" && seal !== "open") || typeof id !== "number" || typeof text !== "string") return null;
  try {
    if (!locks()) return { id, sealed: null };
    return { id, sealed: seal === "seal" ? safeStorage.encryptString(text).toString("base64") : safeStorage.decryptString(Buffer.from(text, "base64")) };
  } catch { return { id, sealed: null }; }
}
