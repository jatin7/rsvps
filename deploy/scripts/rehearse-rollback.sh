#!/usr/bin/env bash
# Rehearses a deploy and a rollback with the real release bundle, in a
# throwaway folder on the CI runner. Nothing touches the server. CI runs it
# after the release check:
#
#   bash deploy/scripts/rehearse-rollback.sh dist/rsvps-release.tar.gz
#
# It makes a "previous" release from the same bundle under another id, then
# runs deploy/scripts/release.sh as the deploy and Rollback workflows do:
#
#   1. activate the previous release
#   2. activate this release
#   3. rollback, with no id: back to the previous release
#   4. rollback to this release: forward again
#
# After each step, /api/health must report the expected version with the
# database ok. A stand-in for sudo plays systemd: it restarts
# `node server.js` from the live release, with the server's environment.
# Real node, curl and PostgreSQL do the rest.
#
# Needs DATABASE_URL (a throwaway database: it is migrated and seeded) and
# a free port, 3200 unless REHEARSAL_PORT says otherwise.
set -euo pipefail

[[ -f ${1:-} ]] || { echo "Usage: $0 <release bundle .tar.gz>" >&2; exit 2; }
[[ -n ${DATABASE_URL:-} ]] || { echo "Set DATABASE_URL to a throwaway database." >&2; exit 2; }
BUNDLE=$(realpath "$1")
SCRIPT=$(realpath "$(dirname "$0")/release.sh")
export REHEARSAL_PORT=${REHEARSAL_PORT:-3200}

T=$(mktemp -d)
export RSVPS_ROOT=$T/opt-rsvps
export RSVPS_HEALTH_URL=http://127.0.0.1:$REHEARSAL_PORT/api/health
ROOT=$RSVPS_ROOT

cleanup() {
  if [[ -f $ROOT/web.pid ]]; then kill "$(cat "$ROOT/web.pid")" 2>/dev/null || true; fi
  rm -rf "$T"
}
trap cleanup EXIT

die() {
  echo "FAILED: $*" >&2
  if [[ -f $ROOT/web.log ]]; then
    echo "Last lines of the app's output:" >&2
    tail -n 30 "$ROOT/web.log" >&2
  fi
  exit 1
}

# This release's id is the one the bundle reports.
ID=$(tar -xzOf "$BUNDLE" ./.env.production | sed -n 's/^APP_VERSION=//p')
[[ $ID =~ ^[0-9a-f]{7,40}$ ]] || die "The bundle has no commit id in .env.production."
PREVIOUS=$(printf 'previous-%s' "$ID" | sha1sum | cut -c1-40)

# The server's layout: /opt/rsvps/.env and releases/<id>.tar.gz.
mkdir -p "$ROOT/releases" "$T/bin" "$T/previous"
cat >"$ROOT/.env" <<EOF
DATABASE_URL=$DATABASE_URL
APP_URL=http://127.0.0.1:$REHEARSAL_PORT
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
EOF
cp "$BUNDLE" "$ROOT/releases/$ID.tar.gz"
tar -xzf "$BUNDLE" -C "$T/previous"
sed -i "s/^APP_VERSION=.*/APP_VERSION=$PREVIOUS/" "$T/previous/.env.production"
tar -czf "$ROOT/releases/$PREVIOUS.tar.gz" -C "$T/previous" .
rm -rf "$T/previous"

# Stand-in for `sudo -n /usr/bin/systemctl restart …`, following
# deploy/systemd/rsvps-web.service: restart stops the old process, then
# starts `node server.js` in the live release if it has one, with only the
# unit's environment and /opt/rsvps/.env.
cat >"$T/bin/sudo" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
[[ ${1:-} == -n ]] && shift
case "$*" in
  "/usr/bin/systemctl restart rsvps-web.service")
    if [[ -f $RSVPS_ROOT/web.pid ]]; then
      pid=$(cat "$RSVPS_ROOT/web.pid")
      kill "$pid" 2>/dev/null || true
      for _ in $(seq 1 100); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
      rm -f "$RSVPS_ROOT/web.pid"
    fi
    [[ -f $RSVPS_ROOT/current/server.js ]] || exit 0 # ConditionPathExists
    cd "$RSVPS_ROOT/current"
    env -i PATH="$PATH" HOME="$HOME" \
      NODE_ENV=production HOSTNAME=127.0.0.1 PORT="$REHEARSAL_PORT" \
      nohup node --env-file="$RSVPS_ROOT/.env" server.js >>"$RSVPS_ROOT/web.log" 2>&1 &
    echo $! >"$RSVPS_ROOT/web.pid"
    ;;
  "/usr/bin/systemctl restart rsvps-worker.service") ;; # no worker yet
  *)
    echo "stand-in sudo: not allowed: $*" >&2
    exit 1
    ;;
esac
EOF
chmod +x "$T/bin/sudo"

release() {
  echo
  echo "== release.sh $*"
  PATH="$T/bin:$PATH" bash "$SCRIPT" "$@" || die "release.sh $* failed."
}

expect_live() {
  local body live
  live=$(basename "$(readlink "$ROOT/current")")
  [[ $live == "$1" ]] || die "current points at $live, expected $1."
  body=$(curl -fsS --max-time 5 "$RSVPS_HEALTH_URL") || die "/api/health did not answer."
  [[ $body == *"\"version\":\"$1\""* ]] || die "Expected version $1, health said: $body"
  [[ $body == *'"status":"ok"'* && $body == *'"db":{"status":"ok"'* ]] ||
    die "Health is not ok: $body"
  echo "ok    $1 is live: health ok, database ok"
}

release activate "$PREVIOUS"
expect_live "$PREVIOUS"
release activate "$ID"
expect_live "$ID"
release rollback
expect_live "$PREVIOUS"
release rollback "$ID"
expect_live "$ID"

history=$(awk '{ print $2, $3 }' "$ROOT/releases.log" | tr '\n' ',')
expected="$PREVIOUS deploy,$ID deploy,$PREVIOUS rollback,$ID rollback,"
[[ $history == "$expected" ]] || die "Unexpected history: $history"

echo
echo "Rehearsal passed: deployed $PREVIOUS (previous) and $ID, rolled back"
echo "to the previous release and forward again, each verified by /api/health."
