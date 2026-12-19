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
failed() { printf 'failed %s\n' "$version" > "$receipt"; }

attempt=0
while kill -0 "$old_pid" 2>/dev/null; do
  [ "$attempt" -lt 20 ] || { failed; exit 1; }
  attempt=$((attempt + 1))
  sleep 1
done

cd "$parent" || exit 1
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
  kill "$candidate" 2>/dev/null || true
  attempt=0
  while [ "$attempt" -lt 10 ] && kill -0 "$candidate" 2>/dev/null; do
    attempt=$((attempt + 1))
    sleep 1
  done
  kill -KILL "$candidate" 2>/dev/null || true
  wait "$candidate" 2>/dev/null || true
  mv "$current" "$stage/failed" || { failed; exit 1; }
fi
failed
mv "$backup" "$current" || exit 1
rm -f "$health"
rm -rf "$stage"
"$executable" </dev/null >/dev/null 2>&1 &
