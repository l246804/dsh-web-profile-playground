#!/bin/sh
set -eu

host="${DSH_HOST:-$(hostname -I | tr ' ' '\n' | grep -v '^$' | head -n1)}"
exec dsh web --port "${DSH_PORT:-8080}" --host "$host" --no-open "$@"
