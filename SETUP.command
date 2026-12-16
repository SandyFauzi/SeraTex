#!/bin/bash
# Setup SeraTex untuk macOS (EKSPERIMENTAL): klik dua kali sekali saja.
# Memakai Python dan LaTeX yang sudah ada di Mac; yang belum ada dipasang
# sebagai versi portabel ke folder runtime/.

cd "$(dirname "$0")" || exit 1
exec bash setup/setup-mac.sh "$@"
