#!/bin/bash
# SeraTex Setup for macOS (EXPERIMENTAL): double-click it once.
# Uses the Python and LaTeX already on this Mac. Whatever is missing is
# installed as a portable copy in the runtime/ folder.

cd "$(dirname "$0")" || exit 1
exec bash setup/setup-mac.sh "$@"
