/**
 * The game server's address as someone types it: a URL (http(s) or ws(s)), or just a host with or
 * without a port, which gets `scheme` ("http:" or "https:"). Null if it cannot be an address.
 */
export function cleanEndpoint(input: string, scheme: string): string | null {
  const text = input.trim();
  // (browsers disagree about spaces: some take them as part of the name)
  if (text === "" || /\s/.test(text)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `${scheme}//${text}`);
    const web = { "ws:": "http:", "wss:": "https:" }[url.protocol] ?? url.protocol;
    if (web !== "http:" && web !== "https:") return null;
    // (without the slashes at the end: paths are added to it)
    return `${web}//${url.host}${url.pathname}`.replace(/\/+$/, "");
  } catch {
    return null;
  }
}
