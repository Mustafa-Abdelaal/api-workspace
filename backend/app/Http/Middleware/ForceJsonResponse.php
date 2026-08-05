<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Without an explicit `Accept: application/json`, Laravel treats validation/auth
 * failures as traditional web requests and redirects instead of returning JSON —
 * which breaks CORS for any client that doesn't set the header (found debugging
 * Scenario Suite runs against /auth/login, Phase 6). Forcing it here means every
 * api/* error response is JSON regardless of what the client sent.
 */
class ForceJsonResponse
{
    public function handle(Request $request, Closure $next): Response
    {
        $request->headers->set('Accept', 'application/json');

        return $next($request);
    }
}
