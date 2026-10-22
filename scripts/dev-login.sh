#!/usr/bin/env bash
# Dev-only sign-in for agents' live UI checks (CLAUDE.md §4 UI CHECK). Mints a Sanctum token for an
# existing dev-DB user, so a Playwright walk can sign in through the login screen's Token tab without
# knowing or resetting that user's password. Run it from the repo root.
#
#   scripts/dev-login.sh                       the first 100 dev users (email · name · admin)
#   scripts/dev-login.sh --project "<name>"    members of projects with that name: role, edit right
#   scripts/dev-login.sh <email>               a Token-tab login string and an API bearer for <email>
#
# Refuses unless the app container runs with APP_ENV=local. Minting deletes that user's older
# agent-live-check tokens. The API bearer expires after 24 hours; the Token-tab string doesn't
# (Token-tab login ignores expiry), and each Token-tab login creates a long-lived browser session,
# so sign out at the end of the walk.

set -euo pipefail
cd "$(dirname "$0")/.."

docker compose ps --status running --services 2>/dev/null | grep -qx app \
  || { echo "dev-login: the app container isn't running (docker compose up -d app)" >&2; exit 1; }

docker compose exec -T app php artisan env 2>/dev/null | grep -q '\[local\]' \
  || { echo "dev-login: the app container's APP_ENV isn't local; refusing" >&2; exit 1; }

if [ $# -eq 0 ]; then
  docker compose exec -T app php artisan tinker --execute='
    foreach (App\Models\User::orderBy("email")->limit(100)->get() as $u) {
      echo $u->email, "  ·  ", $u->name, $u->is_admin ? "  ·  admin" : "", PHP_EOL;
    }
    $more = App\Models\User::count() - 100;
    if ($more > 0) echo "… ", $more, " more; use --project \"<name>\" to list one project'"'"'s members", PHP_EOL;'
  exit 0
fi

if [ "$1" = --project ]; then
  [ $# -eq 2 ] || { echo "dev-login: usage: scripts/dev-login.sh --project \"<project name>\"" >&2; exit 1; }
  docker compose exec -T -e DEV_LOGIN_PROJECT="$2" app php artisan tinker --execute='
    $projects = App\Models\Project::where("name", getenv("DEV_LOGIN_PROJECT"))->get();
    if ($projects->isEmpty()) echo "dev-login: no project with that name", PHP_EOL;
    foreach ($projects as $p) {
      echo $p->name, " (", $p->id, ")", PHP_EOL;
      foreach (App\Models\ProjectMember::with("user")->where("project_id", $p->id)->get() as $m) {
        echo "  ", $m->user->email, "  ·  ", $m->role->value, "  ·  ", $m->canEdit() ? "can edit" : "can'"'"'t edit", PHP_EOL;
      }
    }'
  exit 0
fi

out="$(docker compose exec -T -e DEV_LOGIN_EMAIL="$1" app php artisan tinker --execute='
  $u = App\Models\User::where("email", getenv("DEV_LOGIN_EMAIL"))->first();
  if (! $u) { echo "dev-login: no user with that email (run without arguments to list them)", PHP_EOL; return; }
  $u->tokens()->where("name", "agent-live-check")->delete();
  $t = $u->createToken("agent-live-check", ["*"], now()->addDay());
  echo "token_tab_login=", $t->accessToken->token, PHP_EOL;
  echo "api_bearer=", $t->plainTextToken, PHP_EOL;')"
case "$out" in
  *api_bearer=*) printf '%s\n' "$out" ;;
  *) printf '%s\n' "$out" >&2; exit 1 ;;
esac
