#!/usr/bin/env bash
# Downloads the map data for the Relief style and renders it on this machine. Run it once after cloning.
#   ./get-maps.sh                       the world, with extra detail for Europe
#   ./get-maps.sh Japan "New Zealand"   adds the same detail for more countries
#   ./get-maps.sh --force               rebuild everything
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

missing=()
command -v python3 >/dev/null || missing+=(python3)
python3 -c 'import PIL' 2>/dev/null || missing+=(python3-pil)
if [ "${#missing[@]}" -gt 0 ]; then
  if ! command -v apt-get >/dev/null; then
    echo "This needs Python 3 and its Pillow package. Please install them, for example: pip install pillow" >&2
    exit 1
  fi
  echo "Installing ${missing[*]} ..."
  if [ "$(id -u)" -eq 0 ]; then sudo=(); else sudo=(sudo); fi
  "${sudo[@]}" apt-get update
  "${sudo[@]}" apt-get install -y --no-install-recommends "${missing[@]}"
fi
exec python3 tools/get_maps.py "$@"
