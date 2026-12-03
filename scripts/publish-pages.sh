#!/usr/bin/env bash
# Publica dist-static en la rama gh-pages de Aletheia Codex.
# Fuerza un único commit para no acumular despliegues.
set -euo pipefail

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
source_dir="$repo_root/dist-static"
worktree="$(mktemp -d /tmp/opencode/codex-pages.XXXXXX)"
branch="pages-publish-$$"

cleanup() {
	cd "$repo_root"
	git worktree remove --force "$worktree" 2>/dev/null || true
	git worktree prune
	git branch -D "$branch" >/dev/null 2>&1 || true
}
trap cleanup EXIT

if [ ! -f "$source_dir/index.html" ]; then
	echo "Falta $source_dir/index.html. Ejecute primero: pnpm export:static" >&2
	exit 1
fi

cd "$repo_root"
git worktree add --detach "$worktree" HEAD >/dev/null
cd "$worktree"
git checkout --orphan "$branch" >/dev/null 2>&1
find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -a "$source_dir/." .

git add -A
git -c user.name="Johan Gutierrez" -c user.email="johangutierrez@outlook.cl" \
	commit -m "Publicar Aletheia Codex en GitHub Pages" >/dev/null
git push --force origin "HEAD:gh-pages"
