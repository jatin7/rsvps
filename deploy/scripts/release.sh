#!/usr/bin/env bash
# Releases on the server (ADR-001, docs/deploy.md). GitHub Actions runs this
# as the deploy user over SSH, sending the file on standard input:
#
#   ssh deploy@<host> bash -s -- activate <sha>    < deploy/scripts/release.sh
#   ssh deploy@<host> bash -s -- rollback [<sha>]  < deploy/scripts/release.sh
#   ssh deploy@<host> bash -s -- status            < deploy/scripts/release.sh
#
# activate  Unpack releases/<sha>.tar.gz, migrate and seed the database,
#           point `current` at the release, restart the services and check
#           /api/health. If the check fails, go back to the release that was
#           live.
# rollback  Point `current` at an earlier release that is still on the
#           server (by default the one that was live before the current
#           one), restart and check. The database is not rolled back.
# status    Show the live release, the releases kept, and recent history.
set -euo pipefail

# RSVPS_ROOT and RSVPS_HEALTH_URL are only for trying this script elsewhere.
ROOT=${RSVPS_ROOT:-/opt/rsvps}
RELEASES=$ROOT/releases
HISTORY=$ROOT/releases.log # one line per change: <UTC time> <sha> <how>
KEEP=5
HEALTH_URL=${RSVPS_HEALTH_URL:-http://127.0.0.1:3000/api/health}

say() { printf '%s  %s\n' "$(date -u +%H:%M:%S)" "$*"; }
fail() {
  say "FAILED: $*" >&2
  exit 1
}
valid_id() { [[ ${1:-} =~ ^[0-9a-f]{7,40}$ ]]; }

live_id() {
  local target
  target=$(readlink "$ROOT/current" 2>/dev/null) || return 0
  basename "$target"
}

# Replace the symlink in one step, so `current` is never missing.
point_current_at() {
  ln -sfn "$RELEASES/$1" "$ROOT/current.new"
  mv -T "$ROOT/current.new" "$ROOT/current"
}

restart() {
  sudo -n /usr/bin/systemctl restart rsvps-web.service
  sudo -n /usr/bin/systemctl restart rsvps-worker.service
}

# True once /api/health answers "ok" for release $1. Waits up to a minute.
healthy() {
  local body
  for _ in $(seq 1 30); do
    if body=$(curl -fsS --max-time 3 "$HEALTH_URL" 2>/dev/null) &&
      [[ $body == *'"status":"ok"'* && $body == *"\"version\":\"$1\""* ]]; then
      return 0
    fi
    sleep 2
  done
  return 1
}

record() { printf '%s %s %s\n' "$(date -u +%FT%TZ)" "$1" "$2" >>"$HISTORY"; }

# Make $1 live. If it fails the health check, make $2 live again (or, with
# no $2, remove `current` so the services stay down) and return 1.
switch_to() {
  local target=$1 previous=$2
  point_current_at "$target"
  restart
  if healthy "$target"; then return 0; fi

  say "Release $target did not pass the health check."
  if [[ -n $previous && -d $RELEASES/$previous ]]; then
    say "Going back to $previous."
    point_current_at "$previous"
    restart
    if healthy "$previous"; then
      say "Back on $previous."
    else
      say "WARNING: $previous does not pass the health check either."
    fi
  else
    rm -f "$ROOT/current"
    restart
  fi
  return 1
}

# Keep the newest $KEEP releases, and always the live one.
prune() {
  local live dir
  live=$(live_id)
  rm -rf "$RELEASES"/*.unpacking
  while read -r dir; do
    dir=${dir%/}
    [[ $(basename "$dir") == "$live" ]] && continue
    rm -rf "$dir"
    say "Removed old release $(basename "$dir")."
  done < <(ls -1dt "$RELEASES"/*/ 2>/dev/null | tail -n +$((KEEP + 1)))
}

status() {
  say "Live release: $(live_id)"
  say "Releases on the server, newest first:"
  ls -1dt "$RELEASES"/*/ 2>/dev/null | xargs -r -n1 basename | sed 's/^/    /' || true
  if [[ -f $HISTORY ]]; then
    say "Recent changes:"
    tail -n 5 "$HISTORY" | sed 's/^/    /'
  fi
}

activate() {
  local id=$1 previous dir archive
  previous=$(live_id)
  dir=$RELEASES/$id
  archive=$RELEASES/$id.tar.gz

  if [[ ! -d $dir ]]; then
    [[ -f $archive ]] || fail "$archive is missing."
    rm -rf "$dir.unpacking"
    mkdir "$dir.unpacking"
    tar -xzf "$archive" -C "$dir.unpacking"
    touch "$dir.unpacking" # prune() keeps the newest by this time
    mv "$dir.unpacking" "$dir"
  fi
  rm -f "$archive"
  say "Release $id unpacked."

  # Migrations must keep the live release working (expand, then contract;
  # ADR-010), because it serves requests until the switch below.
  cd "$dir"
  NODE_ENV=production node --env-file="$ROOT/.env" migrate/index.mjs migrate
  NODE_ENV=production node --env-file="$ROOT/.env" migrate/index.mjs seed --no-sample-data

  switch_to "$id" "$previous" ||
    fail "Release $id was not deployed. Live release: $(live_id)."
  record "$id" deploy
  say "Release $id is live."
  prune
  status
}

rollback() {
  local target=${1:-} current
  current=$(live_id)
  [[ -n $current ]] || fail "No release is live, so there is nothing to roll back."

  if [[ -z $target ]]; then
    # The newest release in the history that isn't live and is still here.
    local candidates
    mapfile -t candidates < <(awk '{ print $2 }' "$HISTORY" 2>/dev/null | tac)
    for candidate in "${candidates[@]}"; do
      if [[ $candidate != "$current" && -d $RELEASES/$candidate ]]; then
        target=$candidate
        break
      fi
    done
    [[ -n $target ]] || fail "No earlier release is on the server."
  fi
  [[ -d $RELEASES/$target ]] ||
    fail "Release $target is not on the server. Available: $(ls -1t "$RELEASES" | tr '\n' ' ')"
  [[ $target != "$current" ]] || fail "Release $target is already live."

  say "Rolling back from $current to $target."
  switch_to "$target" "$current" ||
    fail "Rollback did not work. Live release: $(live_id)."
  record "$target" rollback
  say "Release $target is live."
  status
}

case "${1:-}" in
activate)
  valid_id "${2:-}" || fail "Usage: release.sh activate <commit sha>"
  activate "$2"
  ;;
rollback)
  [[ -z ${2:-} ]] || valid_id "$2" || fail "Usage: release.sh rollback [<commit sha>]"
  rollback "${2:-}"
  ;;
status) status ;;
*) fail "Usage: release.sh activate <sha> | rollback [<sha>] | status" ;;
esac
