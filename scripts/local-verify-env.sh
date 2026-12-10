#!/usr/bin/env bash
# Local verification environment (decision D9). Source it before running tests:
#   source scripts/local-verify-env.sh
# Writes a repository-local php.ini under .sites-runtime/php (ignored by Git) so native PHP
# loads PDO SQLite and the kit extensions without changing the system PHP configuration.
# Override PYTHON_DIR or PHP_BIN when the tools live elsewhere. Nothing here installs software.
set -u
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
php_bin="${PHP_BIN:-$(command -v php || true)}"
if [ -z "$php_bin" ]; then echo "PHP is not on PATH; PHP checks will fail rather than skip." >&2; else
 ext="$(dirname "$php_bin")/ext"; ini_dir="$root/.sites-runtime/php"; mkdir -p "$ini_dir"
 win() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1"; fi; }
 if [ -d "$ext" ]; then
  { printf 'extension_dir="%s"\n' "$(win "$ext")"; for e in pdo_sqlite sqlite3 mbstring openssl sodium fileinfo curl gd zip intl; do printf 'extension=%s\n' "$e"; done; printf 'memory_limit=512M\n'; } > "$ini_dir/php.ini"
  export PHPRC="$(win "$ini_dir")"
 fi
fi
# Windows: Python's UTF-8 mode matches the Linux behaviour the kit scripts assume.
export PYTHONUTF8=1
if [ -n "${PYTHON_DIR:-}" ]; then export PATH="$PYTHON_DIR:$PATH"; fi
if ! python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)' >/dev/null 2>&1; then echo "python3 (3.9+) is required by kit assembly and the PHP helpers; set PYTHON_DIR to a directory containing python3." >&2; fi
echo "node $(node --version 2>/dev/null) · php $("${php_bin:-php}" -r 'echo PHP_VERSION;' 2>/dev/null) · $(python3 --version 2>&1) · PHPRC=${PHPRC:-unset}"
