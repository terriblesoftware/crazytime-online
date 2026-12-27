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

# A page to judge written rounds by eye: those in `paths` (folders or files; without any, all under
# ~/.local/state/crazytime-online). What you decide becomes a test (README, "Written games")
judge *paths:
    #!/usr/bin/env bash
    set -euo pipefail
    cd server && cargo build --release --example judge && cd ..
    server/target/release/examples/judge server/tests/games/judged.jsonl {{ if paths == "" { "~/.local/state/crazytime-online" } else { paths } }} &
    trap 'kill $! 2>/dev/null' EXIT
    cd web && pnpm exec vite --port 5199 --strictPort --open /judge.html

web:
    cd web && pnpm dev

# A new version, before it is rolled out on the server: `just release 0.2.0` sets the number, checks
# and builds everything, commits and tags it. Pushes nothing. (README, "Releasing")
release version:
    #!/usr/bin/env bash
    set -euo pipefail
    new="{{version}}"
    stop() { echo "release: $1" >&2; exit 1; }
    files=(server/Cargo.toml server/Cargo.lock web/package.json)

    [[ $new =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || stop "a version looks like 0.2.0, not '$new'"
    [[ $(git branch --show-current) == main ]] || stop "not on main"
    [[ -z $(git status --porcelain) ]] || stop "there are uncommitted changes"
    now=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' web/package.json)
    last=$(git tag --list 'v[0-9]*' --sort=-v:refname | sed -n '1s/^v//p')
    newest=$(printf '%s\n' "$now" "$last" "$new" | sort -V | tail -n 1)
    [[ $newest == "$new" ]] || stop "$new is older than $newest"
    [[ $new != "$last" ]] || stop "$new is already released"

    # whatever goes wrong before the commit: the number goes back to what it was
    trap 'git checkout --quiet HEAD -- "${files[@]}"' EXIT
    sed -i "0,/^version = \".*\"$/s//version = \"$new\"/" server/Cargo.toml
    sed -i "/^name = \"crazytime-server\"$/{n;s/^version = \".*\"$/version = \"$new\"/}" server/Cargo.lock
    sed -i "s/^  \"version\": \".*\",$/  \"version\": \"$new\",/" web/package.json
    just check
    just nix-build

    git add -- "${files[@]}"
    git diff --cached --quiet || git commit --quiet -m "Version $new"
    git tag --annotate "v$new" -m "Version $new"
    trap - EXIT
    echo "v$new is ready. To publish it: git push origin main v$new"
