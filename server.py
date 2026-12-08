"""Zero-dependency localhost HTTP server for the 600-question Driver License Quizizz web app."""
from __future__ import annotations

import argparse
import functools
import http.server
import socketserver
import webbrowser
from pathlib import Path

WEB_DIR = Path(__file__).resolve().parent / "web"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self) -> None:
        if self.path.endswith((".html", ".js", ".css", ".json")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, format: str, *args) -> None:
        pass


class ReusableTCPServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


def serve(port: int = 8766, open_browser: bool = False) -> None:
    handler = functools.partial(QuietHandler, directory=str(WEB_DIR))
    url = f"http://localhost:{port}"
    with ReusableTCPServer(("127.0.0.1", port), handler) as httpd:
        print(f"600 Cau Lai Xe Quizizz local server running at {url}")
        print("Press Ctrl+C to stop.")
        if open_browser:
            webbrowser.open(url)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run local 600-question Quizizz web server.")
    parser.add_argument("--port", type=int, default=8766, help="Port to listen on (default: 8766).")
    parser.add_argument("--open", action="store_true", help="Open default browser automatically.")
    args = parser.parse_args()
    serve(port=args.port, open_browser=args.open)


if __name__ == "__main__":
    main()
