/** Characters the server uses for lobby codes (no 0/O/1/I to avoid misreads). Mirrors `LobbyCode::new`. */
export const LOBBY_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const LOBBY_CODE_LENGTH = 6;

export type LobbyCodeCheck =
  | { readonly ok: true; readonly code: string }
  | { readonly ok: false; readonly reason: "length" }
  | { readonly ok: false; readonly reason: "character"; readonly character: string };

/** Normalizes user input (trim, upper-case) and validates it against the server's code format. */
export function checkLobbyCode(input: string): LobbyCodeCheck {
  const code = input.trim().toUpperCase();
  if (code.length !== LOBBY_CODE_LENGTH) return { ok: false, reason: "length" };
  for (const character of code) {
    if (!LOBBY_CODE_ALPHABET.includes(character)) return { ok: false, reason: "character", character };
  }
  return { ok: true, code };
}
