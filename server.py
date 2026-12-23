#!/usr/bin/env python3
"""Serves the Travel animator: python3 server.py [PORT]"""
import os, pathlib, re, sys, urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parent
PUBLIC = re.compile(r'^/(index\.html|style\.css|(js|data|vendor)/[\w.-]+|data/relief/[\w-]+\.jpg)?$')


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kw):
        super().__init__(*args, directory=str(ROOT), **kw)

    def send_head(self):  # only the app itself; .git, notes and settings stay private
        if PUBLIC.match(urllib.parse.urlsplit(self.path).path):
            return super().send_head()
        self.send_error(404)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')  # pick up a git pull right away
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    server = ThreadingHTTPServer((os.environ.get('HOST', '0.0.0.0'), int(sys.argv[1]) if len(sys.argv) > 1 else 8090), Handler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
