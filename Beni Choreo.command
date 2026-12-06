#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if curl --noproxy '*' -fsS --max-time 2 http://127.0.0.1:8770/api/state 2>/dev/null | /usr/bin/grep -q '"app": "beni-choreo"'; then
  exec open http://127.0.0.1:8770/
fi
exec uv run --script choreo.py --open
