#!/bin/bash
# Runs every check against a throwaway copy of the app's data. Nothing in the
# local database is touched. Needs free ports 5173 and 5199, ffmpeg and Chrome.
set -eu
root=$(cd "$(dirname "$0")" && pwd)
export D1_STATE=$(mktemp -d)
wait_for() {
  for _ in $(seq 60); do
    curl -s -o /dev/null "$1" && return
    sleep 1
  done
  echo "$1 did not start"
  cat "$D1_STATE"/*.log
  exit 1
}
for port in 5173 5199; do
  if curl -s -o /dev/null "http://localhost:$port"; then
    echo "Port $port is in use. Stop the dev server first."
    exit 1
  fi
done
# The server gets its own process group, so its children stop with it.
stop() {
  [ -z "${api:-}" ] || kill -- "-$api" 2>/dev/null || true
  rm -rf "$D1_STATE"
}
trap stop EXIT
trap 'exit 1' INT TERM

cd "$root"
[ -f .dev.vars ] || {
  echo 'Copy .dev.vars.example to .dev.vars and set BETTER_AUTH_SECRET first.'
  exit 1
}
umask 077
{
  grep '^BETTER_AUTH_SECRET=' .dev.vars
  echo 'MODE=demo'
  echo 'LOCAL_UPLOAD=true'
  echo 'BETTER_AUTH_URL=http://localhost:5173'
  echo 'TRUSTED_ORIGINS=http://localhost:5173'
} >"$D1_STATE/vars"
# Steps that don't depend on each other run at the same time.
pnpm run lint >"$D1_STATE/lint.log" 2>&1 &
lint=$!
# These need no server, and would only slow the browsers down later on.
pnpm run test:unit >"$D1_STATE/test:unit.log" 2>&1 &
unit=$!
pnpm run build >"$D1_STATE/build.log" 2>&1 &
build=$!
npx wrangler d1 migrations apply DB --local --persist-to "$D1_STATE" >"$D1_STATE/d1.log" 2>&1 ||
  { cat "$D1_STATE/d1.log"; exit 1; }
node --no-warnings -e "import('./apps/api/test/identity.mjs').then((m) => m.seed())"
wait "$build" || { cat "$D1_STATE/build.log"; exit 1; }
wait "$lint" || { cat "$D1_STATE/lint.log"; exit 1; }
set -m
# The built site and the API as the one deployed Worker serves them.
npx wrangler dev --port 5173 --inspector-port 9341 --persist-to "$D1_STATE" --env-file "$D1_STATE/vars" >"$D1_STATE/api.log" 2>&1 &
api=$!
set +m
wait_for http://localhost:5173/api/me
export API=http://127.0.0.1:5173

failed=0
pids=$unit
# The groups use their own accounts, so they can share the server.
for group in test:publishing test:accounts; do
  pnpm run "$group" >"$D1_STATE/$group.log" 2>&1 &
  pids="$pids $!"
done
# All the browsers at once would starve each other.
for group in test:planning test:switcher test:chat; do
  pnpm run "$group" &
  pids="$pids $!"
done
pnpm run test:web || failed=1
for pid in $pids; do wait "$pid" || failed=1; done
pids=
for group in test:worst test:update test:reschedule test:phone; do
  pnpm run "$group" &
  pids="$pids $!"
done
for pid in $pids; do wait "$pid" || failed=1; done
for log in "$D1_STATE"/test:*.log; do
  grep -E '^(✖|ℹ (pass|fail|all files|Error: .*coverage))' "$log" || true
  [ "$failed" = 0 ] || cat "$log"
done
# What the server itself logged about a failure.
[ "$failed" = 0 ] || grep -v '\[wrangler:info\]' "$D1_STATE/api.log" || true
exit "$failed"
