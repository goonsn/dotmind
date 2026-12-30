/** Fetches the words of the picked language before anything else runs, the window included. Without them everything is in English. */
const lang = localStorage.getItem("dotmind.lang") ?? "en";
if (/^[a-z]{2}$/.test(lang) && lang !== "en") {
  let words = {};
  try {
    const ask = new XMLHttpRequest();
    ask.open("GET", `/words/${lang}.json`, false); ask.send();
    if (ask.status === 200 || !ask.status) words = JSON.parse(ask.responseText);
  } catch { /* English will do */ }
  (globalThis as { words?: unknown }).words = { lang, words };
}
export {};
