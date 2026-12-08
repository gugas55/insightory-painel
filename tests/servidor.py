"""Servidor local que se comporta como o GitHub Pages: um endereço que não é ficheiro recebe o 404.html.
    python3 tests/servidor.py            # http://localhost:8123/?demo
"""
import functools, http.server, os, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Pages(http.server.SimpleHTTPRequestHandler):
    def send_error(self, code, message=None, explain=None):
        if code != 404:
            return super().send_error(code, message, explain)
        with open(os.path.join(RAIZ, "404.html"), "rb") as f:
            corpo = f.read()
        self.send_response(404)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)


porta = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
http.server.ThreadingHTTPServer(("127.0.0.1", porta), functools.partial(Pages, directory=RAIZ)).serve_forever()
