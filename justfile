# Run inside `nix develop`.

default: check

# Every quality gate. Must pass before committing.
check: server-check web-check protocol-drift

server-check:
    cd server && cargo fmt --check
    cd server && cargo clippy --all-targets -- -D warnings
    cd server && cargo test --quiet

web-check:
    cd web && pnpm typecheck
    cd web && pnpm lint
    cd web && pnpm format:check
    cd web && pnpm test

# Regenerate TypeScript protocol types from the server's Rust types.
gen:
    find web/src/protocol/generated -name '*.ts' -delete
    cd server && cargo test --quiet --lib export_bindings

# Fails when generated protocol types differ from what is committed (staged counts as committed).
protocol-drift: gen
    git diff --exit-code --stat -- web/src/protocol/generated
    test -z "$(git ls-files --others --exclude-standard -- web/src/protocol/generated)"

# Builds every Nix package (the web client's dependency hash in nix/web.nix goes stale when
# web dependencies change: this catches it; see README "Updating the Nix build").
nix-build:
    nix build .#server .#web .#play --no-link

# Dev servers (the autopilot plays your seat in the bench and the e2e scripts)
server:
    cd server && CRAZYTIME_DEV_AUTOPILOT=1 cargo run

# Judges every round written down again: what is different now? (README, "Written games")
replay *args:
    cd server && cargo run --quiet --release -- replay {{args}}

web:
    cd web && pnpm dev
