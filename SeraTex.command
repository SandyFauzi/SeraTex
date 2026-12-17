#!/bin/bash
# SeraTex for macOS (EXPERIMENTAL): starts the local server, then the
# browser. Keep this Terminal window open while using SeraTex.

cd "$(dirname "$0")" || exit 1

PYTHON_EXE="runtime/python-mac/bin/python3"
PYTHON_PATH_FILE="runtime/python-path-mac.txt"

# Without the portable Python, use the Python on this Mac that setup chose.
if [ ! -x "$PYTHON_EXE" ] && [ -f "$PYTHON_PATH_FILE" ]; then
    PYTHON_EXE="$(cat "$PYTHON_PATH_FILE")"
fi

if [ ! -x "$PYTHON_EXE" ]; then
    echo "SeraTex is not set up yet."
    echo "Run SETUP.command first."
    echo
    read -r -p "Press Enter to close this window." _
    exit 1
fi

"$PYTHON_EXE" -B app/server.py "$@"
status=$?

# After a normal stop, this is the end. After an error, the window stays
# open so the message can be read.
if [ "$status" -ne 0 ]; then
    echo
    read -r -p "Press Enter to close this window." _
fi

exit "$status"
