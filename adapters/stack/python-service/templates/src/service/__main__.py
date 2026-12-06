"""Serve locally: PYTHONPATH=src python3 -m service [port]. Production runs make_app() behind any WSGI server."""
import logging
import os
import sys
from wsgiref.simple_server import make_server

from .app import make_app

logging.basicConfig(level=logging.INFO, format="%(message)s")
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
with make_server("127.0.0.1", port, make_app(salt=os.environ.get("HASH_SALT", "dev-only"))) as server:
    logging.info('{"event": "server.started", "port": %d}', port)
    server.serve_forever()
