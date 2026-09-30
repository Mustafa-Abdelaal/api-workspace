<?php

use App\Http\Middleware\EnsureAdmin;
use App\Http\Middleware\ForceJsonResponse;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\HandleCors;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->prepend(HandleCors::class);
        $middleware->api(prepend: ForceJsonResponse::class);
        $middleware->alias(['admin' => EnsureAdmin::class]);
        // An imported OpenAPI document is data, not form input: an `enum: [""]`, an empty
        // `example` or a pattern's edge whitespace must reach the importer as sent.
        $isImport = fn (Request $request) => $request->is('api/integrations/*/sync', 'api/projects/*/openapi-import', 'api/openapi-import');
        $middleware->trimStrings(except: [$isImport]);
        $middleware->convertEmptyStringsToNull(except: [$isImport]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        //
    })->create();
