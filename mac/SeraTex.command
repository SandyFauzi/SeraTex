#!/bin/bash
# SeraTex for macOS (EXPERIMENTAL): double-click to open it.
# The first time, this prepares Python and LaTeX. After that, it starts the
# local server and opens the browser. Keep this Terminal window open while
# using SeraTex.

cd "$(dirname "$0")/.." || exit 1

PYTHON_EXE=""

find_python() {
    PYTHON_EXE="runtime/python-mac/bin/python3"

    # Without the portable Python, use the Python on this Mac that setup chose.
    if [ ! -x "$PYTHON_EXE" ] && [ -f "runtime/python-path-mac.txt" ]; then
        PYTHON_EXE="$(cat "runtime/python-path-mac.txt")"
    fi

    [ -x "$PYTHON_EXE" ]
}

run_setup() {
    # After a failure, setup.sh waits for a key, so the message can be read.
    bash mac/setup.sh "$@" || exit 1
}

# "SeraTex.command --setup" runs setup again. Options for setup.sh can follow.
if [ "${1:-}" = "--setup" ]; then
    shift
    run_setup "$@"
    set --
elif ! find_python || [ ! -f "runtime/setup-done-mac.txt" ]; then
    run_setup
fi

find_python
"$PYTHON_EXE" -B app/server.py "$@"
status=$?

# After a normal stop, this is the end. After an error, the window stays
# open so the message can be read.
if [ "$status" -ne 0 ]; then
    echo
    read -r -p "Press Enter to close this window." _
fi

exit "$status"
