#!/usr/bin/env bash
# Starts the Travel animator. Installs Python 3 first if it is missing (asks for your password).
#   ./start.sh              then open the address it prints
#   PORT=9000 ./start.sh    use another port
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

port="${PORT:-8090}"

if ! command -v python3 >/dev/null; then
  if ! command -v apt-get >/dev/null; then
    echo "The Travel animator needs Python 3. Please install it: https://www.python.org" >&2
    exit 1
  fi
  echo "Installing Python 3 ..."
  if [ "$(id -u)" -eq 0 ]; then sudo=(); else sudo=(sudo); fi
  "${sudo[@]}" apt-get update
  "${sudo[@]}" apt-get install -y --no-install-recommends python3
  hash -r
fi

if ! python3 -c 'import socket, sys; s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind(("0.0.0.0", int(sys.argv[1])))' "$port" 2>/dev/null; then
  echo "Can't use port $port, something else may be running on it. Try another: PORT=9000 ./start.sh" >&2
  exit 1
fi

if grep -qs '^ENABLED=yes' /etc/ufw/ufw.conf; then
  echo "The firewall (ufw) is on. If others cannot connect: sudo ufw allow $port/tcp"
fi
echo "Travel animator on this computer: http://localhost:$port"
for ip in $(hostname -I 2>/dev/null || true); do
  case "$ip" in *:*|172.1[7-9].*) ;; *) echo "From other devices:               http://$ip:$port" ;; esac
done
if [ ! -f data/lines.js ] || [ ! -f data/relief/world.jpg ] || [ ! -f data/satellite/world.jpg ]; then
  echo "Some map styles are missing. To add Atlas, Relief and Satellite: ./get-maps.sh"
fi
echo "Press Ctrl+C to stop."
exec python3 server.py "$port"
