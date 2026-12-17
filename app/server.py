"""
SeraTex: a local LaTeX editor in the browser.

Starts a server on 127.0.0.1 and opens the browser, like Jupyter Notebook.
It uses only the Python standard library, so the portable Python installed
by setup is enough to run it.

Usage:
    python server.py                 start and open the browser
    python server.py --port 9000     use another port
    python server.py --no-browser    do not open the browser
"""

import argparse
import os
import sys
import threading
import webbrowser

# The embeddable Python does not add the folder of the script to sys.path.
APP_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, APP_DIR)

from seratex import VERSION  # noqa: E402
from seratex import config  # noqa: E402
from seratex import sharing  # noqa: E402
from seratex import upgrade  # noqa: E402
from seratex.handler import create_server  # noqa: E402


def parse_arguments():
    parser = argparse.ArgumentParser(description="SeraTex - local LaTeX editor")
    parser.add_argument("--port", type=int, default=config.DEFAULT_PORT)
    parser.add_argument("--no-browser", action="store_true", help="do not open the browser automatically")
    return parser.parse_args()


def print_banner(url, engine):
    print("=" * 60)
    print(f"  SeraTex {VERSION} - local LaTeX editor")
    print("=" * 60)
    print(f"  Address      : {url}")
    print(f"  Projects     : {config.PROJECTS_DIR}")

    if engine["available"]:
        print(f"  LaTeX engine : {engine['source']} ({engine['version']})")
    else:
        print("  LaTeX engine : NOT INSTALLED - close SeraTex and open it again to install it")

    print()
    print("  Keep this window open while you use SeraTex.")
    print("  Press Ctrl+C here (or click 'Shut down' in the browser) to stop.")
    print("=" * 60)


def main():
    # Print every line right away, also when the output goes to a file.
    sys.stdout.reconfigure(line_buffering=True)

    arguments = parse_arguments()
    upgrade.prepare_folders()
    config.prepare_environment()

    server, port = create_server(arguments.port)
    url = f"http://127.0.0.1:{port}/"
    engine = config.detect_engine()

    if not engine["available"]:
        config.request_setup()

    print_banner(url, engine)

    if not arguments.no_browser:
        threading.Timer(0.8, webbrowser.open, args=[url]).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nSeraTex stopped.")
    finally:
        sharing.stop_all()
        server.server_close()


if __name__ == "__main__":
    main()
