/** names are at most this many characters (server/src/lobby.rs MAX_NAME_CHARS) */
export const MAX_NAME_CHARS = 20;

/**
 * A name as the server will take it: trimmed, 1 to 20 characters (counted as the server does,
 * by code point, so an emoji is one), no control characters. Null if it would be refused.
 * (The server also refuses a name someone else in the lobby has.)
 */
export function cleanName(name: string): string | null {
  const trimmed = name.trim();
  // code points, like Rust's chars().count() (an emoji is one)
  const length = trimmed.match(/./gsu)?.length ?? 0;
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
  if (length === 0 || length > MAX_NAME_CHARS || /[\u0000-\u001f\u007f-\u009f]/.test(trimmed)) return null;
  return trimmed;
}
