/**
 * The server's enums arrive in serde's externally tagged form: unit variants are bare strings
 * (`"ServerClosed"`), data variants are single-key objects (`{ "RoundStarted": RoundInfo }`).
 * `tag` turns any such value into a discriminated union `{ type, value }` that TypeScript can
 * switch over exhaustively.
 */
export type Tagged<U> = U extends string
  ? { readonly type: U; readonly value: undefined }
  : U extends object
    ? { [K in keyof U]: { readonly type: K; readonly value: U[K] } }[keyof U]
    : never;

export function tag<U extends string | object>(value: U): Tagged<U> {
  if (typeof value === "string") return { type: value, value: undefined } as Tagged<U>;
  const [type, inner] = Object.entries(value)[0] as [string, unknown];
  return { type, value: inner } as Tagged<U>;
}
