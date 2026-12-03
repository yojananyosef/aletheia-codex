#!/usr/bin/env bash
# Publica dist-static en la rama gh-pages de Aletheia Codex.
# Construye el commit sobre la publicación anterior para que Git envíe solo
# los archivos que cambiaron; un huérfano obliga a subir los 300 MB completos.
set -euo pipefail

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
source_dir="$repo_root/dist-static"
worktree="$(mktemp -d /tmp/opencode/codex-pages.XXXXXX)"

cleanup() {
	cd "$repo_root"
	git worktree remove --force "$worktree" 2>/dev/null || true
	git worktree prune
}
trap cleanup EXIT

if [ ! -f "$source_dir/index.html" ]; then
	echo "Falta $source_dir/index.html. Ejecute primero: pnpm export:static" >&2
	exit 1
fi

# GitHub Pages sirve el proyecto bajo /aletheia-codex. Un export con base "/"
# carga los assets desde la raíz y rompe el espejo.
if ! grep -q 'data-base="/aletheia-codex"' "$source_dir/read/ETCBC4/Genesis/1/index.html"; then
	echo "dist-static no apunta a /aletheia-codex. Ejecute: pnpm export:static" >&2
	exit 1
fi

cd "$repo_root"

# Sin la rama publicada no hay base sobre la que diferenciar. Es preferible
# fallar a subir un huérfano de 300 MB por una caída de red.
if ! git fetch origin gh-pages; then
	echo "No se pudo leer gh-pages. Revise la conexión y reintente." >&2
	exit 1
fi
base="$(git rev-parse FETCH_HEAD)"

git worktree add --detach "$worktree" "$base" >/dev/null
cd "$worktree"
find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -a "$source_dir/." .

git add -A
if git diff --cached --quiet; then
	echo "Sin cambios que publicar."
	exit 0
fi

git -c user.name="Johan Gutierrez" -c user.email="johangutierrez@outlook.cl" \
	commit -m "Publicar Aletheia Codex en GitHub Pages" >/dev/null
git push --force-with-lease="gh-pages:$base" origin "HEAD:gh-pages"
