#!/bin/sh
set -u

old_pid=$1
current=$2
stage=$3
entry=$4
health=$5
receipt=$6
version=$7
parent=${current%/*}
case "$stage" in
  "$parent"/.standin-stage-*) ;;
  *) exit 1 ;;
esac
[ -n "$parent" ] && [ "$stage" = "$parent/${stage##*/}" ] && [ -e "$stage/next" ] || exit 1

executable=$current
if [ -n "$entry" ]; then executable=$current/$entry; fi
backup=$stage/previous
reason='The app could not be moved. Check that its folder is writable.'
failed() { printf 'failed %s\n%s\n' "$version" "$reason" > "$receipt"; }

# Waits up to $2 seconds for process $1 to end.
wait_exit() {
  attempt=0
  while kill -0 "$1" 2>/dev/null; do
    [ "$attempt" -lt "$2" ] || return 1
    attempt=$((attempt + 1))
    sleep 1
  done
}

cd "$parent" || exit 1
if ! wait_exit "$old_pid" 20; then
  kill -KILL "$old_pid" 2>/dev/null || true
  wait_exit "$old_pid" 10 || true
fi

if ! mv "$current" "$backup"; then
  failed
  "$executable" </dev/null >/dev/null 2>&1 &
  exit 1
fi
if mv "$stage/next" "$current"; then
  STANDIN_UPDATE_HEALTH=$health "$executable" </dev/null >/dev/null 2>&1 &
  candidate=$!
  attempt=0
  while [ "$attempt" -lt 90 ] && kill -0 "$candidate" 2>/dev/null; do
    if [ -f "$health" ]; then
      printf 'installed %s\n' "$version" > "$receipt"
      rm -f "$health"
      rm -rf "$stage"
      exit 0
    fi
    attempt=$((attempt + 1))
    sleep 1
  done
  reason='The updated app did not become ready.'
  kill "$candidate" 2>/dev/null || true
  wait_exit "$candidate" 10 || kill -KILL "$candidate" 2>/dev/null || true
  wait "$candidate" 2>/dev/null || true
  mv "$current" "$stage/failed" || true
fi
failed
if [ -e "$current" ] || ! mv "$backup" "$current"; then
  # The old version could not be put back, so run it from the backup and keep that.
  rm -f "$health"
  if [ -n "$entry" ]; then backup=$backup/$entry; fi
  "$backup" </dev/null >/dev/null 2>&1 &
  exit 1
fi
rm -f "$health"
rm -rf "$stage"
"$executable" </dev/null >/dev/null 2>&1 &
