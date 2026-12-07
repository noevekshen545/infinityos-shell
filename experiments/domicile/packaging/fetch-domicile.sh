#!/usr/bin/env bash
# Parallel ranged download for the Domicile package, using curl (Node's fetch
# times out against this host). Test-build tooling, not shipped.
set -euo pipefail

URL="${DOMICILE_PKG_URL:-https://packages.domicile-desktop.com/arch/x86_64/domicile-1.2.0-1-x86_64.pkg.tar.zst}"
OUT="${DOMICILE_PKG_OUT:-/e/infinityos-build/pacman-cache/domicile-1.2.0-1-x86_64.pkg.tar.zst}"
PARTS="${DOMICILE_PARTS:-16}"
SHA="${DOMICILE_SHA256:-8249b1ff3a4c862b1fc2ebf48eb7bd50b3743a8728c30935bf67b5cf55a01d17}"
TOTAL=311575882

DIR="$OUT.parts"
rm -rf "$DIR"
mkdir -p "$DIR"
CHUNK=$(( (TOTAL + PARTS - 1) / PARTS ))

fetch_part() {
    local index="$1"
    local start=$(( index * CHUNK ))
    local end=$(( start + CHUNK - 1 ))
    [ "$end" -ge "$TOTAL" ] && end=$(( TOTAL - 1 ))
    local file="$DIR/part-$(printf '%03d' "$index")"
    local want=$(( end - start + 1 ))
    for attempt in $(seq 1 24); do
        rm -f "$file"
        if curl -sS -L --retry 3 --retry-delay 3 --connect-timeout 30 \
                -r "$start-$end" -o "$file" "$URL"; then
            local got
            got=$(stat -c%s "$file" 2>/dev/null || echo 0)
            if [ "$got" -eq "$want" ]; then
                echo "part $((index + 1))/$PARTS ok"
                return 0
            fi
            echo "part $((index + 1)) size $got != $want (attempt $attempt)" >&2
        else
            echo "part $((index + 1)) curl failed (attempt $attempt)" >&2
        fi
        sleep $(( attempt * 2 ))
    done
    return 1
}

pids=()
for i in $(seq 0 $(( PARTS - 1 ))); do
    fetch_part "$i" &
    pids+=("$!")
    # Keep the number of live connections bounded.
    if [ "${#pids[@]}" -ge "$PARTS" ]; then
        wait "${pids[0]}" || { echo "a part failed" >&2; exit 1; }
        pids=("${pids[@]:1}")
    fi
done
for pid in "${pids[@]}"; do wait "$pid" || { echo "a part failed" >&2; exit 1; }; done

TMP="$OUT.tmp"
: > "$TMP"
for file in "$DIR"/part-*; do cat "$file" >> "$TMP"; done
GOT=$(stat -c%s "$TMP")
[ "$GOT" -eq "$TOTAL" ] || { echo "size $GOT != $TOTAL" >&2; exit 1; }
ACTUAL=$(sha256sum "$TMP" | awk '{print $1}')
[ "$ACTUAL" = "$SHA" ] || { echo "sha256 $ACTUAL != $SHA" >&2; exit 1; }
mv "$TMP" "$OUT"
echo "saved $OUT ($GOT bytes), sha256 $ACTUAL"
