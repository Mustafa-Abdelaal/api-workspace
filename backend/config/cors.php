<?php

return [
    'paths' => ['api/*', 'sanctum/csrf-cookie'],

    'allowed_methods' => ['*'],

    'allowed_origins' => in_array(env('APP_ENV', 'production'), ['local', 'development'])
        ? []
        : array_values(array_filter(
            array_map('trim', explode(',', (string) env('CORS_ALLOWED_ORIGINS', '')))
        )),

    'allowed_origins_patterns' => in_array(env('APP_ENV', 'production'), ['local', 'development'])
        ? ['#^https?://localhost(:\d+)?$#', '#^https?://127\.0\.0\.1(:\d+)?$#']
        : [],

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    'max_age' => 0,

    'supports_credentials' => true,
];
