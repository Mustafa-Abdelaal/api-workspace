# Laravel 12 Rules

# BaseController

Laravel 12 ships without a base controller.

All controllers extend:

```text
BaseController
````

Project-local implementation only.

---

# BaseULIDModel

All Eloquent models extend:

```text
BaseULIDModel
```

Exceptions:

* User
* PersonalAccessToken

---

# Sanctum Rules

* Bearer tokens exclusively — no sessions or cookies
* Explicit, non-null `expires_at` on every token
* Token pruning scheduled daily
* One token per device per user; `device_name` on login (optional: a login without it — a project's Default login sends only a username and password — gets `LoginDTO::DEFAULT_DEVICE_NAME`)
* On new token: revoke existing tokens for *that device only*; preserve sessions on other devices

## Login-by-token: raw column match, no hashing

`POST /api/auth/login` accepts a `token` field as an alternative to `email`/`password`
(`token` XOR `email`+`password`; `device_name` optional, defaulting to `LoginDTO::DEFAULT_DEVICE_NAME` — see `LoginRequest`/`LoginDTO`).

This is deliberately **not** Sanctum's default `PersonalAccessToken::findToken()` behavior.
`AuthService::resolveUserFromToken()` matches the input directly against the literal
`personal_access_tokens.token` column value:

```php
PersonalAccessToken::where('token', $token)->first();
```

* No `hash('sha256', ...)` is applied to the input — no hashing, no `id|token` prefix parsing.
* The exact string stored in the `token` column can be copied straight out of the database
  (e.g. via a DB client) and pasted into the `token` field to log in as that token's owner.
* This intentionally differs from the standard Sanctum bearer-token flow (`Authorization:
  Bearer <id>|<plaintext>`), which still works unchanged for authenticating *requests*
  (`EnsureFrontendRequestsAreStateful` / `auth:sanctum` middleware). This rule applies only
  to the `login` endpoint's `token`-based resolution path.

---

# Migration Ordering

`after()` must appear before `constrained()`.

Correct:

```php
$table->foreignUlid('resource_id')
    ->after('x')
    ->constrained();
```

Wrong:

```php
$table->foreignUlid('resource_id')
    ->constrained()
    ->after('x');
```

---

# new-expression Chaining

Forbidden:

```php
return (new ProjectResource($project))
    ->response();
```

Required:

```php
$resource = new ProjectResource($project);

return $resource->response();
```

Reason:

* PHP 8.3 compatibility

````