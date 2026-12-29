#!/bin/sh
set -eu

: "${DSH_HOME:=/dsh/dsh-home}"
: "${HOME:=/dsh/home}"
: "${XDG_RUNTIME_DIR:=/dsh/runtime}"
: "${TMPDIR:=/dsh/tmp}"
: "${DSH_PORT:=8080}"
export DSH_HOME HOME XDG_RUNTIME_DIR TMPDIR DSH_PORT

host="${DSH_HOST:-$(hostname -I | tr ' ' '\n' | grep -v '^$' | head -n1)}"
exec dsh web --port "$DSH_PORT" --host "$host" --no-open "$@"
