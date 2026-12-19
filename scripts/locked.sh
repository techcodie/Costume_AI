#!/bin/sh
# scripts/locked.sh: run one command while holding one of this machine's shared locks.
#
#   LOCKS=<the machine's lock folder> scripts/locked.sh <name> <command> [args...]
#
# docs/checks.md section 6 names the folder and says which run takes which lock:
# `e2e` for every run that resets tables on the shared Postgres (browser runs,
# the DB and API suites, test:no-skips), `tsc` for a typecheck.
#
# What it guarantees, and how:
#
# 1. LOCKS has no default, and must be a folder that already exists. A lock in
#    a folder nobody else uses stops nobody, and a typo would make one.
# 2. The lock is a directory made by mkdir, which is atomic. That is the form
#    the older runner scripts use (`mkdir "$S/e2e.lock"`), so they and this
#    exclude each other.
# 3. The lock is held exactly as long as the command runs. TERM, INT or HUP sent
#    to this script stops the command's whole process tree, and the lock is
#    released only after the command has exited. An EXIT trap alone cannot do
#    this: zsh skips it when a signal ends the shell, which leaves the lock
#    behind, and bash runs it while the command carries on, which frees the
#    lock under a running suite.
# 4. The holder signs the lock (the file `holder` inside it): this script's pid
#    and start time, the command's pid and start time, the branch, the commit,
#    the folder and the command line.
# 5. A waiter clears a lock only when it is provably stale: it is signed, and
#    neither the holder nor the command still runs. A pid counts as running
#    only with the start time recorded beside it, so a reused pid cannot keep a
#    dead lock alive. An unsigned lock (an older runner's, or a holder killed
#    before it signed) is never cleared here: after the wait limit the waiter
#    says how old it is and how to clear it by hand.
# 6. The e2e lock also waits while any `playwright test` runs outside a lock.
# 7. A wait has a limit, and the waiter says every five minutes whom it waits for.
#
# Settings, all optional: LOCK_POLL_SECONDS (30), LOCK_WAIT_SECONDS (10800),
# LOCK_KILL_AFTER_SECONDS (120: how long a stopped command may take before its
# tree is killed), LOCK_FOREIGN_PATTERN (`playwright test` for e2e, none for
# other locks; empty switches the guard off).
#
# Exit: the command's own status; 128 + the signal when stopped by one; 64 for
# a usage error; 75 when the wait limit passed.
#
# Checked by scripts/locked-selftest.sh.

set -u
# Run by zsh (`zsh scripts/locked.sh`), behave as sh: zsh does not split an
# unquoted variable into words, so `kill -TERM $victims` would signal nobody.
if [ -n "${ZSH_VERSION:-}" ]; then emulate sh; fi

usage() {
  echo "usage: LOCKS=<lock folder> $0 <name> <command> [args...]" >&2
  exit 64
}
[ $# -ge 2 ] || usage
name=$1
shift
case $name in
  '' | */* | .*) echo "locked.sh: a lock name is a plain word, not '$name'" >&2; exit 64 ;;
esac
if [ -z "${LOCKS:-}" ]; then
  echo "locked.sh: LOCKS is not set. Set it to this machine's one lock folder (docs/checks.md section 6)." >&2
  echo "locked.sh: there is no default: a lock in a folder nobody else uses stops nobody." >&2
  exit 64
fi
if [ ! -d "$LOCKS" ]; then
  echo "locked.sh: LOCKS=$LOCKS is not a folder. Every session uses the same existing folder; check the name." >&2
  exit 64
fi

L="$LOCKS/$name.lock"
POLL=${LOCK_POLL_SECONDS:-30}
WAIT_MAX=${LOCK_WAIT_SECONDS:-10800}
KILL_AFTER=${LOCK_KILL_AFTER_SECONDS:-120}
if [ "$name" = e2e ]; then FOREIGN=${LOCK_FOREIGN_PATTERN-playwright test}; else FOREIGN=${LOCK_FOREIGN_PATTERN-}; fi

say() { printf 'locked.sh %s: %s\n' "$name" "$*" >&2; }

# The start time of a running pid; empty when nothing runs under that pid.
started_at() { ps -o lstart= -p "$1" 2>/dev/null; }

# Whether a pid still runs AND is the process recorded with that start time.
runs() {
  [ -n "$1" ] || return 1
  now_started=$(started_at "$1")
  [ -n "$now_started" ] || return 1
  [ -z "${2:-}" ] || [ "$now_started" = "$2" ]
}

field() { sed -n "s/^$1=//p" "$2" 2>/dev/null | head -n 1; }

# 0 when the lock is signed and neither its holder nor its command runs.
stale() {
  h="$L/holder"
  [ -f "$h" ] || return 1
  hp=$(field pid "$h")
  [ -n "$hp" ] || return 1
  if runs "$hp" "$(field pid_started "$h")"; then return 1; fi
  cp=$(field child "$h")
  if [ -n "$cp" ] && runs "$cp" "$(field child_started "$h")"; then return 1; fi
  return 0
}

# One clearer at a time (the .clearing directory), and the staleness is checked
# again inside it, so two waiters cannot both clear and then both take the lock.
clear_if_stale() {
  stale || return 1
  mkdir "$L.clearing" 2>/dev/null || return 1
  if stale; then
    say "clearing a stale lock, signed: $(tr '\n' ' ' < "$L/holder")"
    rm -rf "$L"
    rmdir "$L.clearing"
    return 0
  fi
  rmdir "$L.clearing"
  return 1
}

describe() {
  h="$L/holder"
  if [ -f "$h" ]; then
    printf 'pid %s (%s at %s, in %s, since %s): %s' "$(field pid "$h")" "$(field branch "$h")" \
      "$(field sha "$h")" "$(field dir "$h")" "$(field started "$h")" "$(field command "$h")"
  else
    printf 'an unsigned lock, made %s (an older runner, or a holder killed before it signed)' \
      "$(stat -f '%Sm' "$L" 2>/dev/null || stat -c '%y' "$L" 2>/dev/null)"
  fi
}

foreign() {
  [ -n "$FOREIGN" ] || return 1
  pgrep -fl "$FOREIGN" 2>/dev/null | grep -v 'locked\.sh' | grep -q .
}

# Every descendant of a pid, deepest first. The subshell keeps the loop
# variable of one level from being overwritten by the next.
descendants() {
  for d in $(pgrep -P "$1" 2>/dev/null); do
    (descendants "$d")
    echo "$d"
  done
}

held=0
child=
child_started=
killer=
sig_rc=

release() {
  [ "$held" = 1 ] || return 0
  held=0
  owner=$(field pid "$L/holder")
  if [ -z "$owner" ] || [ "$owner" = "$$" ]; then
    rm -rf "$L"
  else
    say "not releasing $L: it is signed by pid $owner, not by this one"
  fi
}

on_signal() {
  if [ -n "$child" ]; then
    # Stop the command's whole tree. The loop below waits for the command to
    # end and releases the lock after it, never before.
    sig_rc=$1
    say "signal received: stopping the command's process tree (pid $child), then releasing"
    victims="$(descendants "$child") $child"
    # shellcheck disable=SC2086
    kill -TERM $victims 2>/dev/null
    if [ -z "$killer" ]; then
      # Its own sleep is stopped with it, and it holds none of the caller's
      # output, so a pipe reading this script closes when the script ends.
      (
        trap 'kill "$nap" 2>/dev/null; exit 0' TERM
        sleep "$KILL_AFTER" &
        nap=$!
        wait "$nap"
        if runs "$child" "$child_started"; then
          # shellcheck disable=SC2086
          kill -KILL $(descendants "$child") "$child" 2>/dev/null
        fi
      ) < /dev/null > /dev/null 2>&1 &
      killer=$!
    fi
  else
    release
    exit "$1"
  fi
}
trap 'on_signal 143' TERM
trap 'on_signal 130' INT
trap 'on_signal 129' HUP
trap 'release' EXIT

# ── take the lock ──
began=$(date +%s)
last_said=0
while :; do
  if mkdir "$L" 2>/dev/null; then
    held=1
    break
  fi
  if clear_if_stale; then continue; fi
  now=$(date +%s)
  if [ $((now - began)) -ge "$WAIT_MAX" ]; then
    say "gave up after $((now - began)) s. The lock is held by $(describe)"
    say "if nothing of that kind still runs (ps, pgrep -fl 'playwright test'), clear it by hand: rm -rf '$L'"
    exit 75
  fi
  if [ $((now - last_said)) -ge 300 ]; then
    say "waiting for $L, held by $(describe)"
    last_said=$now
  fi
  sleep "$POLL"
done

{
  echo "pid=$$"
  echo "pid_started=$(started_at $$)"
  echo "branch=$(git branch --show-current 2>/dev/null || echo '-')"
  echo "sha=$(git rev-parse --short HEAD 2>/dev/null || echo '-')"
  echo "dir=$PWD"
  echo "started=$(date '+%Y-%m-%d %H:%M:%S %Z')"
  echo "command=$*"
} > "$L/holder.tmp" && mv "$L/holder.tmp" "$L/holder"

# A run started outside any lock uses the same database: wait for it too.
last_said=0
while foreign; do
  now=$(date +%s)
  if [ $((now - began)) -ge "$WAIT_MAX" ]; then
    say "gave up after $((now - began)) s: a run outside the lock still matches '$FOREIGN':"
    pgrep -fl "$FOREIGN" | grep -v 'locked\.sh' >&2
    exit 75
  fi
  if [ $((now - last_said)) -ge 300 ]; then
    say "lock taken, but a run outside it matches '$FOREIGN'; waiting for it to end"
    last_said=$now
  fi
  sleep "$POLL"
done

say "took $L after $(( $(date +%s) - began )) s"
if command -v caffeinate >/dev/null 2>&1; then
  # Keep a Mac awake while this script runs: it sleeps after one idle minute.
  caffeinate -ims -w $$ < /dev/null > /dev/null 2>&1 &
fi

# ── run the command, and wait for it to END ──
"$@" &
child=$!
child_started=$(started_at "$child")
{
  echo "child=$child"
  echo "child_started=$child_started"
} >> "$L/holder"

rc=0
while :; do
  wait "$child"
  rc=$?
  # 0-128: the command's own status. Above 128 either the command died of a
  # signal or a trapped signal interrupted the wait; only a command that has
  # gone ends the loop.
  if [ "$rc" -le 128 ] || ! runs "$child" "$child_started"; then break; fi
done
if [ -n "$killer" ]; then kill "$killer" 2>/dev/null; fi

took=$(( $(date +%s) - began ))
release
say "released $L after $took s; the command exited $rc"
exit "${sig_rc:-$rc}"
