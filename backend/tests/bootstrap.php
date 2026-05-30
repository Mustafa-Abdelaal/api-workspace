<?php

use Illuminate\Support\Env;

// `php artisan test` bootstraps Laravel (to resolve the Artisan command) before phpunit
// runs. That bootstrap populates $_SERVER, $_ENV, and getenv() with values from .env via
// Dotenv's three adapters (ServerConstAdapter, EnvConstAdapter, PutenvAdapter — checked in
// that order). We must override all three here so the test app's createApplication() sees
// the correct values and loads .env.testing instead of .env.
putenv('APP_ENV=testing');
putenv('DB_DATABASE=api_workspace_test');
$_ENV['APP_ENV'] = 'testing';
$_ENV['DB_DATABASE'] = 'api_workspace_test';
$_SERVER['APP_ENV'] = 'testing';
$_SERVER['DB_DATABASE'] = 'api_workspace_test';

require __DIR__.'/../vendor/autoload.php';

// Also reset the static Env::$repository so it is rebuilt from the values above
// rather than the stale snapshot from the Artisan bootstrap.
// ReflectionProperty::setAccessible() is a no-op since PHP 8.1 — omitted.
$ref = new ReflectionProperty(Env::class, 'repository');
$ref->setValue(null, null);
