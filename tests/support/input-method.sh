#!/bin/sh
# Stand-in for a desktop IME in tests/zotero11.py's temporary profile.
set -eu
case "$*" in
    ""|engine) cat "$HOME/engine" ;;
    -c) printf 1 > "$HOME/engine" ;;
    -o) printf 2 > "$HOME/engine" ;;
    "engine xkb:us::eng"|"engine libpinyin") printf %s "$2" > "$HOME/engine" ;;
    *) exit 1 ;;
esac
