#!/bin/bash
# Runs every check against a throwaway copy of the app's data. Nothing in the
# local database is touched. Needs free ports 5173, 5199 and 8787, ffmpeg and Chrome.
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
for port in 5173 5199 8787; do
  if curl -s -o /dev/null "http://localhost:$port"; then
    echo "Port $port is in use. Stop the dev servers first."
    exit 1
  fi
done
# Each server gets its own process group, so its children stop with it.
stop() {
  for pid in ${api:-} ${web:-}; do kill -- "-$pid" 2>/dev/null || true; done
  rm -rf "$D1_STATE"
}
trap stop EXIT
trap 'exit 1' INT TERM

cd "$root/backend"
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
npx tsc --noEmit &
types=$!
(cd "$root/frontend" && pnpm run build) >"$D1_STATE/build.log" 2>&1 &
build=$!
npx wrangler d1 migrations apply DB --local --persist-to "$D1_STATE" >"$D1_STATE/d1.log" 2>&1 ||
  { cat "$D1_STATE/d1.log"; exit 1; }
node --no-warnings -e "import('./test/identity.mjs').then((m) => m.seed())"
wait "$types"
wait "$build" || { cat "$D1_STATE/build.log"; exit 1; }
set -m
npx wrangler dev --port 8787 --inspector-port 9341 --persist-to "$D1_STATE" --env-file "$D1_STATE/vars" >"$D1_STATE/api.log" 2>&1 &
api=$!
# The built site as Workers serves it, including its headers.
cd "$root/frontend"
npx wrangler dev --port 5173 --inspector-port 9342 >"$D1_STATE/web.log" 2>&1 &
web=$!
set +m
wait_for http://localhost:8787/api/me
wait_for http://localhost:5173

failed=0
cd "$root/backend"
pids=
# The groups use their own accounts, so they can share the server.
for group in test:unit test:publishing test:accounts; do
  pnpm run "$group" >"$D1_STATE/$group.log" 2>&1 &
  pids="$pids $!"
done
(cd "$root/frontend" && pnpm run test:worst) &
pids="$pids $!"
(cd "$root/frontend" && pnpm test) || failed=1
for pid in $pids; do wait "$pid" || failed=1; done
for log in "$D1_STATE"/test:*.log; do
  grep -E '^(✖|ℹ (pass|fail))' "$log" || true
  [ "$failed" = 0 ] || cat "$log"
done
# What the server itself logged about a failure.
[ "$failed" = 0 ] || grep -v '\[wrangler:info\]' "$D1_STATE/api.log" || true
exit "$failed"
