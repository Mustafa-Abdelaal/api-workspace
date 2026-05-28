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
* One token per device per user; `device_name` required on login
* On new token: revoke existing tokens for *that device only*; preserve sessions on other devices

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