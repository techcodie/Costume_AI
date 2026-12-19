#!/bin/sh
# scripts/locked-selftest.sh: holds scripts/locked.sh to what its header promises.
#
#   sh scripts/locked-selftest.sh                  # locked.sh run by /bin/sh, as its first line asks
#   RUN_WITH=zsh sh scripts/locked-selftest.sh     # or by zsh, bash or dash
#
# It makes its own lock folder under $TMPDIR and never touches a shared lock.
# Its own processes match a pattern made for this run, never `playwright
# test`, so a browser run elsewhere on the machine changes nothing here.
# About thirty seconds. Exit 0 only when every line says PASS.
#
# The assertions are about ORDER, never about how fast anything was: "the lock
# went only after the command had ended" holds on a loaded machine as on an
# idle one.

set -u
HERE=$(cd "$(dirname "$0")" && pwd)
LS="$HERE/locked.sh"
RUN_WITH=${RUN_WITH:-sh}
T=$(mktemp -d "${TMPDIR:-/tmp}/locked-selftest.XXXXXX")
LOCKS="$T/locks"
mkdir "$LOCKS"
export LOCKS
LOCK_POLL_SECONDS=1
# Every wait here is bounded, so a broken locked.sh fails a line instead of hanging.
LOCK_WAIT_SECONDS=20
LOCK_FOREIGN_PATTERN="locked-selftest-foreign-$$"
export LOCK_POLL_SECONDS LOCK_WAIT_SECONDS LOCK_FOREIGN_PATTERN

fails=0
pass() { echo "PASS  $*"; }
fail() { echo "FAIL  $*"; fails=$((fails + 1)); }

# Poll every 0.2 s, for at most $1 seconds, until the rest of the line succeeds.
within() {
  n=$(($1 * 5))
  shift
  while [ "$n" -gt 0 ]; do
    if "$@"; then return 0; fi
    sleep 0.2
    n=$((n - 1))
  done
  return 1
}
gone() { [ ! -e "$1" ]; }
order() { tr '\n' ',' < "$1"; }
child_of() { sed -n 's/^child=//p' "$LOCKS/$1.lock/holder" 2>/dev/null; }
# A function, so `within` reads the holder afresh on every poll.
has_child() { [ -n "$(child_of "$1")" ]; }

echo "locked.sh run by: $RUN_WITH"

# 1. No default folder.
out=$(env -u LOCKS "$RUN_WITH" "$LS" t1 true 2>&1)
rc=$?
if [ "$rc" = 64 ] && echo "$out" | grep -q 'LOCKS is not set'; then pass "LOCKS unset is refused (64)"; else fail "LOCKS unset: exit $rc: $out"; fi

# 2. A folder that does not exist is refused, not made.
out=$(LOCKS="$T/no-such-folder" "$RUN_WITH" "$LS" t2 true 2>&1)
rc=$?
if [ "$rc" = 64 ] && [ ! -e "$T/no-such-folder" ]; then pass "a missing LOCKS folder is refused and not created"; else fail "missing folder: exit $rc: $out"; fi

# 3. The command's status comes back, and the lock is gone afterwards.
"$RUN_WITH" "$LS" t3 sh -c 'exit 7' 2>/dev/null
rc=$?
if [ "$rc" = 7 ] && gone "$LOCKS/t3.lock"; then pass "exit status passed through; lock released"; else fail "exit $rc, lock $(ls -d "$LOCKS/t3.lock" 2>/dev/null)"; fi

# 4. Two runs exclude each other, and the holder signs the lock.
log="$T/t4"
: > "$log"
"$RUN_WITH" "$LS" t4 sh -c 'echo "A start" >> "$0"; sleep 2; echo "A end" >> "$0"' "$log" 2>/dev/null &
a=$!
within 10 has_child t4
signed=$(grep -c -E '^(pid|pid_started|branch|sha|dir|started|command|child|child_started)=' "$LOCKS/t4.lock/holder" 2>/dev/null)
"$RUN_WITH" "$LS" t4 sh -c 'echo "B start" >> "$0"' "$log" 2>/dev/null &
b=$!
wait "$a"
wait "$b"
if [ "$(order "$log")" = "A start,A end,B start," ]; then pass "a second run waits for the first"; else fail "order: $(order "$log")"; fi
if [ "$signed" = 9 ]; then pass "the holder signs all nine fields"; else fail "holder had $signed of 9 fields"; fi

# 5. TERM: the command is stopped, and the lock goes only after it has ended.
#    The command takes a second to end after its TERM, so a release on the
#    signal itself would be seen here.
#    The kill-after timer is an odd number so its sleep can be looked for after.
LOCK_KILL_AFTER_SECONDS=97 "$RUN_WITH" "$LS" t5 sh -c 'trap "sleep 1; echo ended >> \"\$0\"; exit 0" TERM; while :; do sleep 0.2; done' "$T/t5" 2>/dev/null &
p=$!
within 10 has_child t5
c=$(child_of t5)
kill -TERM "$p"
early=0
n=100
while [ "$n" -gt 0 ] && [ -e "$LOCKS/t5.lock" ]; do sleep 0.1; n=$((n - 1)); done
if kill -0 "$c" 2>/dev/null || ! grep -q ended "$T/t5" 2>/dev/null; then early=1; fi
wait "$p"
rc=$?
if gone "$LOCKS/t5.lock" && [ "$early" = 0 ] && [ "$rc" = 143 ]; then pass "TERM stops the command, then releases (exit 143)"; else fail "TERM: lock $(ls -d "$LOCKS/t5.lock" 2>/dev/null) early=$early exit=$rc"; fi
if pgrep -x -f 'sleep 97' > /dev/null; then fail "the kill-after timer outlived the run (sleep 97 still running)"; else pass "nothing the run started outlives it"; fi

# 6. A command that ignores TERM is killed after LOCK_KILL_AFTER_SECONDS, and only then released.
LOCK_KILL_AFTER_SECONDS=2 "$RUN_WITH" "$LS" t6 sh -c 'trap "" TERM; while :; do sleep 0.2; done' 2>/dev/null &
p=$!
within 10 has_child t6
c=$(child_of t6)
kill -TERM "$p"
sleep 1
held_while_running=0
if [ -e "$LOCKS/t6.lock" ] && kill -0 "$c" 2>/dev/null; then held_while_running=1; fi
wait "$p"
rc=$?
if [ "$held_while_running" = 1 ] && gone "$LOCKS/t6.lock" && ! kill -0 "$c" 2>/dev/null && [ "$rc" = 143 ]; then
  pass "a command ignoring TERM keeps the lock until it is killed"
else
  fail "ignored TERM: held_while_running=$held_while_running lock $(ls -d "$LOCKS/t6.lock" 2>/dev/null) exit=$rc"
fi

# 7. kill -9 on the holder: the command carries on, the lock stays while it
#    runs, and the next run takes it only after the command has ended.
log="$T/t7"
: > "$log"
"$RUN_WITH" "$LS" t7 sh -c 'sleep 3; echo "command end" >> "$0"' "$log" 2>/dev/null &
p=$!
within 10 has_child t7
kill -KILL "$p"
wait "$p" 2>/dev/null
"$RUN_WITH" "$LS" t7 sh -c 'echo "next start" >> "$0"' "$log" 2>/dev/null
if [ "$(order "$log")" = "command end,next start," ]; then pass "a killed holder's lock lasts as long as its command"; else fail "order after kill -9: $(order "$log")"; fi

# 8. A signed lock whose holder and command are both gone is cleared at once.
sh -c 'exit 0' &
dead=$!
wait "$dead"
mkdir "$LOCKS/t8.lock"
printf 'pid=%s\npid_started=x\ncommand=gone\n' "$dead" > "$LOCKS/t8.lock/holder"
out=$("$RUN_WITH" "$LS" t8 true 2>&1)
rc=$?
if [ "$rc" = 0 ] && echo "$out" | grep -q 'clearing a stale lock'; then pass "a stale signed lock is cleared"; else fail "stale lock: exit $rc: $out"; fi

# 9. A reused pid does not keep a dead lock alive: this shell runs, but not
#    with the start time the lock recorded.
mkdir "$LOCKS/t9.lock"
printf 'pid=%s\npid_started=Thu Jan  1 00:00:00 1970\ncommand=old\n' "$$" > "$LOCKS/t9.lock/holder"
out=$("$RUN_WITH" "$LS" t9 true 2>&1)
rc=$?
if [ "$rc" = 0 ] && echo "$out" | grep -q 'clearing a stale lock'; then pass "a reused pid is not mistaken for the holder"; else fail "reused pid: exit $rc: $out"; fi

# 10. An unsigned lock is never cleared: the wait limit passes (75) and the lock is still there.
mkdir "$LOCKS/t10.lock"
out=$(LOCK_WAIT_SECONDS=2 "$RUN_WITH" "$LS" t10 true 2>&1)
rc=$?
if [ "$rc" = 75 ] && [ -d "$LOCKS/t10.lock" ] && echo "$out" | grep -q 'unsigned'; then pass "an unsigned lock is left alone; the wait gives up (75)"; else fail "unsigned: exit $rc: $out"; fi

# 11. The e2e lock waits for a run outside any lock that matches the pattern.
log="$T/t11"
: > "$log"
sh -c 'sleep 2; echo "outside end" >> "$0"; :' "$log" "$LOCK_FOREIGN_PATTERN" &
f=$!
within 10 pgrep -f "$LOCK_FOREIGN_PATTERN" > /dev/null
"$RUN_WITH" "$LS" e2e sh -c 'echo "locked start" >> "$0"' "$log" 2>/dev/null
wait "$f"
if [ "$(order "$log")" = "outside end,locked start," ]; then pass "e2e waits for a run outside the lock"; else fail "foreign order: $(order "$log")"; fi

# 12. A lock signed by somebody else at the end is not deleted.
"$RUN_WITH" "$LS" t12 sh -c 'sleep 1' 2> "$T/t12.err" &
p=$!
within 10 has_child t12
sed 's/^pid=.*/pid=1/' "$LOCKS/t12.lock/holder" > "$T/t12.holder" && cp "$T/t12.holder" "$LOCKS/t12.lock/holder"
wait "$p"
if [ -d "$LOCKS/t12.lock" ] && grep -q 'not releasing' "$T/t12.err"; then pass "another holder's lock is never deleted"; else fail "foreign holder: $(cat "$T/t12.err")"; fi

rm -rf "$T"
if [ "$fails" = 0 ]; then echo "locked-selftest: all passed ($RUN_WITH)"; exit 0; fi
echo "locked-selftest: $fails failed ($RUN_WITH)"
exit 1
