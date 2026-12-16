#!/usr/bin/env bash
# Tests deploy/scripts/release.sh in a throwaway folder, with stand-ins for
# sudo, curl, node and sleep. Touches nothing outside that folder. CI runs it:
#
#   bash deploy/scripts/release.test.sh deploy/scripts/release.sh
set -uo pipefail
T=$(mktemp -d /tmp/rsvps-release-test.XXXXXX)
SCRIPT=$(realpath "$1")
mkdir -p "$T/root/releases" "$T/bin"
: > "$T/root/.env"
cat > "$T/bin/sudo" <<'S'
#!/bin/bash
echo "$*" >> "$RSVPS_ROOT/sudo.log"
S
cat > "$T/bin/curl" <<'S'
#!/bin/bash
v=$(basename "$(readlink "$RSVPS_ROOT/current" 2>/dev/null)")
[[ -n $v && ! -e $RSVPS_ROOT/unhealthy-$v ]] || exit 22
printf '{"status":"ok","app":{"version":"%s","uptimeSeconds":1},"db":{"status":"ok"}}' "$v"
S
cat > "$T/bin/node" <<'S'
#!/bin/bash
echo "node $* (in $(basename "$PWD"))" >> "$RSVPS_ROOT/node.log"
[[ ! -e $RSVPS_ROOT/fail-migrate ]]
S
printf '#!/bin/bash\nexit 0\n' > "$T/bin/sleep"
chmod +x "$T/bin/"*
export RSVPS_ROOT=$T/root PATH=$T/bin:$PATH
R=$RSVPS_ROOT/releases
pack() { mkdir -p "$T/src/$1"; echo "$1" > "$T/src/$1/server.js"; tar -czf "$R/$1.tar.gz" -C "$T/src/$1" .; }
run() { bash "$SCRIPT" "$@" > "$T/out" 2>&1; echo $?; }
live() { basename "$(readlink "$RSVPS_ROOT/current" 2>/dev/null)" 2>/dev/null; }
pass=0; failn=0
expect() { if [[ "$2" == "$3" ]]; then pass=$((pass+1)); echo "ok    $1"; else failn=$((failn+1)); echo "FAIL  $1: got '$2', expected '$3'"; sed 's/^/        /' "$T/out"; fi; }

A=aaaaaaa1; B=bbbbbbb2; C=ccccccc3; D=ddddddd4
pack $A; expect "first deploy succeeds" "$(run activate $A)" 0
expect "A is live" "$(live)" $A
expect "archive removed" "$(ls $R/$A.tar.gz 2>/dev/null | wc -l)" 0
expect "migrate then seed ran in the release" "$(cut -d' ' -f3- $RSVPS_ROOT/node.log | tr '\n' '|')" "migrate/index.mjs migrate (in $A)|migrate/index.mjs seed --no-sample-data (in $A)|"
expect "both services restarted" "$(sort -u $RSVPS_ROOT/sudo.log | tr '\n' '|')" "-n /usr/bin/systemctl restart rsvps-web.service|-n /usr/bin/systemctl restart rsvps-worker.service|"
pack $B; expect "second deploy succeeds" "$(run activate $B)" 0
expect "B is live" "$(live)" $B
expect "rollback without an id" "$(run rollback)" 0
expect "back on A" "$(live)" $A
expect "rollback to B by id" "$(run rollback $B)" 0
expect "B is live again" "$(live)" $B
expect "rollback to the live release refused" "$(run rollback $B)" 1
expect "rollback to an unknown release refused" "$(run rollback 1234567)" 1
expect "rollback with a malicious id refused" "$(run rollback 'abc;touch x')" 1
pack $C; touch "$RSVPS_ROOT/unhealthy-$C"
expect "unhealthy deploy fails" "$(run activate $C)" 1
expect "and B is live again" "$(live)" $B
expect "the failed deploy is not in the history" "$(grep -c $C $RSVPS_ROOT/releases.log)" 0
pack $D; touch "$RSVPS_ROOT/fail-migrate"
expect "deploy with a failing migration fails" "$(run activate $D)" 1
expect "and B stayed live" "$(live)" $B
rm "$RSVPS_ROOT/fail-migrate"
expect "re-running the same deploy works" "$(run activate $D)" 0
for id in eeeeee5 fffffff6 1111111 2222222; do
  pack $id
  run activate $id >/dev/null
  /usr/bin/sleep 1 # newer unpack time for each
done
expect "keeps five releases" "$(ls -1d $R/*/ | wc -l)" 5
expect "latest is live" "$(live)" 2222222
expect "status works" "$(run status)" 0
expect "unknown command refused" "$(run frobnicate)" 1
# A first deploy that fails leaves no release live.
rm -rf "$RSVPS_ROOT"; mkdir -p "$R"; : > "$RSVPS_ROOT/.env"
pack $A; touch "$RSVPS_ROOT/unhealthy-$A"
expect "failed first deploy" "$(run activate $A)" 1
expect "nothing is live" "$(ls $RSVPS_ROOT/current 2>/dev/null | wc -l)" 0
echo "passed $pass, failed $failn"
rm -rf "$T"
[[ $failn -eq 0 ]]
