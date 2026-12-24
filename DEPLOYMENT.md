# Production Deployment Setup Guide

Full-stack deploy of api-workspace (Laravel backend + React SPA frontend) to a
bare-metal Ubuntu server via Azure Pipelines. One pipeline does CI and CD:
`azure-pipelines.yml`, with its stages in `cicd/azure/pipeline-templates/`
(same layout as the WMS pipeline).

Every pull request into `main` runs **Validation** and **Tests** only — the
checks of `scripts/verify.sh --full` (Pint, Larastan, PHPUnit on MySQL,
ESLint, `tsc -b` + `vite build`, Vitest, e2e typecheck) plus `composer audit`.
Test results appear on the run's **Tests** tab. With the branch policy from
step 8 the PR can't be completed until they pass.

Every push to `main` runs the same checks, then, only if they all pass:

1. **BuildFrontend** (Azure-hosted agent) — `npm ci && npm run build` in
   `frontend/`, publishes `frontend/dist` as a pipeline artifact. npm never
   runs on the server.
2. **DeployProduction** (Azure-hosted agent, over SSH to your server — a
   plain job with no Azure environment, so no approval gates it):
   - `git fetch origin && git checkout --force <commit>` in the server's repo
     clone (updates `backend/` and everything else tracked by git)
   - `composer deploy` inside `backend/` — `composer install --no-dev`,
     `artisan optimize:clear`, `artisan migrate --force`, `artisan optimize`,
     `artisan queue:restart`
   - reload PHP-FPM (flushes opcache so the new code is actually served)
   - upload the pipeline-built `frontend/dist` into the server's
     `frontend/dist` (staged into `dist-incoming` first, then swapped in with
     `mv` so nginx is never served a half-written directory)

## Before deploying the auth-areas migration (ADR 039)

The commit that adds `2026_10_26_000002_create_auth_areas_and_logins` copies
each project's Default Auth and Login Token Automation into a *Default* login
and **drops the old storage**. Pushing it to `main` runs that migration on
production straight away (`composer deploy` runs `migrate --force`, with no
approval). So preview the copy against production *before* that push, from a
separate checkout on the server that the live app never uses.

The server only gets commits through `git fetch origin`, so first push the
commit to a branch other than `main`. The pipeline deploys only when the branch
is `main` (`isMain` in `azure-pipelines.yml`); a push to another branch deploys
nothing. From your machine:

```bash
git push origin HEAD:refs/heads/preview/auth-logins
```

Then on the server, as the deploy user (the checkout lives in its home, so the
copied `.env` isn't left in a shared directory):

```bash
cd /var/www/api-workspace
git fetch origin preview/auth-logins
git worktree add ~/auth-logins-preview FETCH_HEAD
cd ~/auth-logins-preview/backend
composer install --no-dev
install -m 600 /var/www/api-workspace/backend/.env .env   # production database; owner-only
php artisan postboy:migrate-auth-logins --dry-run        # writes nothing
cd /var/www/api-workspace
git worktree remove --force ~/auth-logins-preview
```

Afterwards delete the preview branch from your machine:
`git push origin --delete preview/auth-logins`.

Read what it prints for each project: which values move into variables,
which environments now also log in, and any login settings environments
disagreed on. If something looks wrong, don't push yet. Alternatively, load a
production dump into the local Docker database and run the same command there
(`docker compose exec app php artisan postboy:migrate-auth-logins --dry-run`).

## Prerequisites

- Azure DevOps project with Pipelines enabled
- Production server with:
  - SSH access
  - MySQL 8 reachable from the server
  - PHP 8.2+ with Composer, PHP-FPM
  - Nginx
  - (Optional) Let's Encrypt/certbot for SSL

## Setup Checklist

### 1. Create an SSH service connection

**In Azure DevOps:**

1. **Project Settings** → **Service connections** → **New service connection** → **SSH**
2. Configure:
   - **Connection name:** e.g. `api-workspace-prod`
   - **Server hostname:** your server's IP/domain
   - **Port:** 22
   - **Username:** the deploy user on the server
   - **Authentication method:** Private key (paste the private key generated below)
3. **Save**

This is what lets the *pipeline agent* log into your server. It is unrelated
to how the server itself pulls code from Azure Repos (step 3).

### 2. Create the deploy variable group

**Pipelines** → **Library** → **+ Variable group**, name it
`api-workspace-deploy` (matches the `variables: - group:` line in the
pipeline YAML — rename both together if you pick a different name), with:

| Variable                | Example                    | Notes |
|--------------------------|-----------------------------|-------|
| `SSH_SERVICE_CONNECTION` | `api-workspace-prod`        | name from step 1 |
| `APP_DIRECTORY`          | `/var/www/api-workspace`    | absolute path to the git clone on the server |
| `PHP_FPM_SERVICE`        | `php8.2-fpm`                | systemd unit name (`systemctl status php8.2-fpm`) |

### 3. Give the server its own git credentials

The SSH service connection only lets Azure Pipelines log in to run commands —
the `git fetch origin` step runs *on the server*, as the deploy user, so the
server needs its own way to authenticate to Azure Repos:

- Simplest: generate a dedicated SSH keypair on the server, add the public key
  as a "read-only" SSH key on the Azure DevOps user/PAT used for git access,
  and use the `git@ssh.dev.azure.com:...` clone URL.
- Alternative: an Azure DevOps PAT (Code: Read scope) embedded in an HTTPS
  remote URL (`https://<pat>@dev.azure.com/...`), stored in the repo's
  `.git/config` on the server only (never committed).

### 4. Prepare the server

```bash
sudo mkdir -p /var/www/api-workspace
sudo chown <deploy-user>:<deploy-user> /var/www/api-workspace
cd /var/www/api-workspace
git clone <your-azure-repo-url> .
```

Backend env and storage:

```bash
cd backend
cp .env.example .env
php artisan key:generate
```

Edit `.env` for production — at minimum:

```bash
APP_ENV=production
APP_DEBUG=false
APP_URL=https://your-domain.example

DB_HOST=127.0.0.1          # or your MySQL host — 'mysql' only resolves inside docker-compose
DB_DATABASE=api_workspace
DB_USERNAME=...
DB_PASSWORD=...

CORS_ALLOWED_ORIGINS=https://your-domain.example

# Invite emails: link target and mail transport
FRONTEND_URL=https://your-domain.example
MAIL_MAILER=smtp
MAIL_HOST=...
MAIL_PORT=587
MAIL_USERNAME=...
MAIL_PASSWORD=...
MAIL_FROM_ADDRESS=no-reply@your-domain.example
```

The sign-in limits are exact only with `CACHE_STORE=redis` or `database`; `file` loses counts under parallel requests. If a load balancer or reverse proxy sits in front of nginx, nginx must restore the real client address (`set_real_ip_from` / `real_ip_header`), or every user counts as one address and shares the per-address limits.
Set up Redis, or the `cache` tables (no migration here creates them), before switching, or sign-in fails.

`FRONTEND_URL` is the web app's root. The invite email a newly provisioned
project member receives links to `<FRONTEND_URL>/login`. The email is sent after
the API response goes out, so no queue worker is needed. If sending fails, the
failure is logged (without the email) and the member is still added: the owner
can reveal and copy the temporary password from the Members tab.

Set `MAIL_MAILER` deliberately. The `.env.example` default, `log`, sends nothing:
it writes the **whole email, including the plaintext temporary password**, to
`storage/logs/laravel.log`. If you don't want invite emails delivered, set
`MAIL_MAILER=array`, which discards them.

Storage permissions (one-time; `composer deploy` never changes ownership):

```bash
sudo chgrp -R www-data storage bootstrap/cache
sudo chmod -R ug+rwx storage bootstrap/cache
```

Run the first migration by hand once, so the pipeline's `composer deploy`
only ever applies incremental migrations after this:

```bash
php artisan migrate --force
```

Run Laravel's scheduler every minute. `schedule:run` is **required**: it prunes
expired session tokens daily (`sanctum:prune-expired`) and, every hour, permanently
deletes each member's private `local` environment, with its local-only endpoints and
Resources, once 24 hours have passed since their last personal push
(`environments:prune-local`, ADR 037 §4). It also rechecks, daily, the iSupply access
of anyone who holds personal sync codes and has no live session (`iam:recheck-sync-codes`,
ADR 040 §7). Without it none of this happens: stale local environments pile up, and the
codes of someone who lost access and never opens Postboy keep working. Add one cron entry
for the user PHP-FPM runs as:

```bash
echo '* * * * * cd /var/www/api-workspace/backend && php artisan schedule:run >> /dev/null 2>&1' | \
  sudo crontab -u www-data -
sudo crontab -u www-data -l   # confirm the entry
```

(This replaces that user's crontab; merge by hand if it already has entries.)

### 5. Let the deploy user reload PHP-FPM without a password

The pipeline runs `sudo systemctl reload $(PHP_FPM_SERVICE)` as the deploy
user. Grant exactly that, nothing broader:

```bash
echo '<deploy-user> ALL=(ALL) NOPASSWD: /bin/systemctl reload php8.2-fpm' | \
  sudo tee /etc/sudoers.d/api-workspace-deploy
sudo visudo -c   # validate syntax before trusting the file
```

### 6. Configure nginx

The frontend is a client-routed SPA calling the API at a relative `/api` path
(`frontend/.env`'s `VITE_API_BASE_URL=/api`), so one server block can serve
both: static files for everything else, PHP-FPM for `/api`.

```nginx
server {
    listen 80;
    server_name your-domain.example;

    # React SPA
    root /var/www/api-workspace/frontend/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # Laravel API
    location /api {
        root /var/www/api-workspace/backend/public;
        try_files $uri /index.php?$query_string;

        location ~ \.php$ {
            fastcgi_pass unix:/run/php/php8.2-fpm.sock;
            fastcgi_index index.php;
            fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
            include fastcgi_params;
            # A request may ask the server to wait up to 300 s for its reply (nginx's default is 60 s).
            fastcgi_read_timeout 330;
        }
    }

    location ~ /\.(?!well-known).* {
        deny all;
    }
}
```

Adjust the `fastcgi_pass` socket/port to match your PHP-FPM pool config
(`grep listen /etc/php/8.2/fpm/pool.d/www.conf`). Enable and reload:

```bash
sudo ln -s /etc/nginx/sites-available/api-workspace.conf /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

#### Give proxied sends their own PHP workers

In a browser, a Send to a public API goes through `POST /api/proxy/dispatch`,
and one PHP worker waits there until the target answers: 30 seconds by
default, up to 300 when the request's **Wait up to** says so. A stock PHP-FPM
pool has 5 workers (`grep pm.max_children /etc/php/8.2/fpm/pool.d/www.conf`),
so five slow sends would leave nobody to answer sign-in, saving or sync. A
second pool keeps those waits away from the rest of the API.

Create `/etc/php/8.2/fpm/pool.d/api-workspace-proxy.conf`, with the same
`user` and `group` as `www.conf`:

```ini
[api-workspace-proxy]
user = www-data
group = www-data
listen = /run/php/php8.2-fpm-proxy.sock
listen.owner = www-data
listen.group = www-data
; Workers start when a send needs one and stop after 30 idle seconds.
pm = ondemand
pm.max_children = 20
pm.process_idle_timeout = 30s
```

`pm.max_children` is how many proxied sends can run at the same time; one more
waits for a free worker. A Workflow step with 20 threads uses 20. Each busy
worker takes roughly 50 MB of memory, so raise or lower it to fit the server.

Then add this inside the `server { … }` block above, next to `location /api`
(after certbot has run, the block with `listen 443 ssl`). The `=` makes nginx
pick it over `location /api` for this one address:

```nginx
    # Proxied sends: their own PHP-FPM pool, so a slow target can't hold up the rest of the API.
    location = /api/proxy/dispatch {
        root /var/www/api-workspace/backend/public;
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $document_root/index.php;
        fastcgi_param SCRIPT_NAME /index.php;
        fastcgi_pass unix:/run/php/php8.2-fpm-proxy.sock;
        fastcgi_read_timeout 330;
    }
```

Load the pool first, so its socket exists before nginx uses it:

```bash
sudo php-fpm8.2 -t && sudo systemctl reload php8.2-fpm
ls -l /run/php/php8.2-fpm-proxy.sock
sudo nginx -t && sudo systemctl reload nginx
curl -i -X POST -H 'Accept: application/json' https://your-domain.example/api/proxy/dispatch   # 401 Unauthenticated; 502 = nginx can't reach the pool
```

The deploy's `systemctl reload php8.2-fpm` reloads both pools.

Add SSL once DNS is pointed at the server:

```bash
sudo certbot --nginx -d your-domain.example
```

### 7. Register the pipeline

**Pipelines** → **New pipeline** → **Azure Repos Git** → your repo →
**Existing Azure Pipelines YAML file** → select `/azure-pipelines.yml` →
**Save** (don't run yet if the server isn't ready).

If an older deploy-only pipeline is still registered on
`azure-pipelines-deploy.yml` (removed — `azure-pipelines.yml` replaces it),
disable or delete it.

Before the first run, give the pipeline access to the two resources the
deploy step reads. Azure resolves them when it compiles every run — PR runs
included, even though they never deploy — and rejects the run outright if the
pipeline isn't allowed to use them:

- **Pipelines** → **Library** → `api-workspace-deploy` → **Pipeline
  permissions** → **+** → the pipeline from step 7.
- **Project settings** → **Service connections** → the SSH connection named
  in that group's `SSH_SERVICE_CONNECTION` → **⋮** → **Security** →
  **Pipeline permissions** → **+** → the same pipeline.

The deploy uses no Azure environment (like the deploy pipeline it replaces),
so no environment approvals or checks apply: a `main` run that passes CI
deploys straight away.

Two jobs cancel runs that a newer one has made obsolete: on a PR, a new push
cancels that PR's older runs; on `main`, a finished deploy cancels older
`main` runs still waiting on CI, so they don't deploy an older commit over
it afterwards. Deploys are not serialized, though: two `main` runs whose
deploys overlap (merged about a minute apart) both run, as with the old
deploy pipeline.
Both need the build service to be allowed to stop builds: the pipeline →
**⋮** → **Manage security** → `<Project> Build Service (<org>)` → **Stop
builds** = **Allow**. Without it they only log a warning.

### 8. Require the pipeline on pull requests

Azure Repos ignores the YAML `pr:` block; PR builds run only through a branch
policy:

**Repos** → **Branches** → `main` → **⋮** → **Branch policies** →
**Build validation** → **+** → pick the pipeline from step 7 → Trigger
**Automatic**, Policy requirement **Required**, Build expiration
**Immediately when main is updated** → **Save**.

Every PR into `main` then shows the run under its checks and can't be
completed while it is failing.

### 9. First deployment

Since `frontend/dist` doesn't exist on the server yet, create an empty dir so
the first `mv dist-incoming dist` swap has nothing stale to worry about:

```bash
mkdir -p /var/www/api-workspace/frontend/dist
```

Then push to `main`, or run the pipeline manually (**Pipelines** → the
pipeline from step 7 → **Run pipeline**; untick **Run validation + tests**
to redeploy without re-running CI).

### 10. Post-deployment verification

```bash
ssh <deploy-user>@your-server

sudo systemctl status php8.2-fpm nginx
tail -f /var/www/api-workspace/backend/storage/logs/laravel.log
curl -I https://your-domain.example/api/... # any known route
cd /var/www/api-workspace/backend && php artisan schedule:list   # sanctum:prune-expired and iam:recheck-sync-codes daily, environments:prune-local hourly
```

### 11. The official "Postboy API" project (created once per instance; the deploy keeps it set up)

Postboy describes its own API (`dedoc/scramble`) and pushes it into a project called **Postboy API**
on every deploy, through the same `PUT /api/integrations/postboy/sync` request an outside team would send
(the push step of `cicd/azure/pipeline-templates/deploy.yml`). Every account is a view-only member of that
project, admins can edit it, and accounts created later join it automatically.

Create it once, on the server, as the deploy user:

```bash
cd /var/www/api-workspace/backend
php artisan postboy:official-project            # owner: the oldest admin; or --owner=<email of an admin>
```

- The owner must be an admin, and the `postboy` integration key is reserved: no member can create it. If an
  integration with that key exists that an admin did not create, the command stops; delete that integration
  first.
- Someone made an admin later stays view-only until the next deploy (or you run the command again).

- It prints the project code (`pbi_…`) **once**. Put it in the `api-workspace-deploy` variable group as a
  **secret** named `POSTBOY_SYNC_CODE`, and add `POSTBOY_URL` (the site's address, no trailing slash).
  Until both exist the deploy step prints a message and skips the push.
- **The deploy finishes the setup for you.** Right after the push, the deploy runs
  `php artisan postboy:official-project --existing-only`. That links the project's Default Auth to the
  `POST /auth/login` endpoint and sets the sync endpoint to `Bearer {{syncCode}}`. Both endpoints exist only
  after the first push, so the first deploy with the code in place does the linking; no second manual run.
  `--existing-only` never creates the project and never prints a code, so nothing secret reaches the
  pipeline log; before the project exists the step only says so. A failure turns the run orange and never
  undoes the deploy.
- Each member then fills in their own personal values for the project variables `email`, `password` and
  `syncCode` (all empty for everyone). Default Auth then logs in with that member's own account.
- Running the command again is safe: it adds any account that is missing and creates nothing twice. Lost the
  code? Rotate it on the project's Integrations tab and update the secret.
- The server needs `jq` and `curl` (the push step builds its payload with `jq`).
