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

* explicit `expires_at`
* token pruning scheduled daily
* one token per device per user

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