/** the game's version (web/package.json; the server's is the same: lib/version.test.ts) */
export const VERSION: string = import.meta.env["VITE_VERSION"] as string;
