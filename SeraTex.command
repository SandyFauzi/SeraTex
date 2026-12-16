#!/bin/bash
# SeraTex untuk macOS (EKSPERIMENTAL): menjalankan server lokal lalu
# membuka browser. Jendela Terminal ini harus tetap terbuka selama
# SeraTex dipakai.

cd "$(dirname "$0")" || exit 1

PYTHON_EXE="runtime/python-mac/bin/python3"
PYTHON_PATH_FILE="runtime/python-path-mac.txt"

# Tanpa Python portabel, dipakai Python Mac yang dipilih setup.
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

# Berhenti normal: selesai. Berhenti karena galat: jendela ditahan agar
# pesannya sempat dibaca.
if [ "$status" -ne 0 ]; then
    echo
    read -r -p "Press Enter to close this window." _
fi

exit "$status"
