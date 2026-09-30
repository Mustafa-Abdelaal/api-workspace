<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** The 10 MB cap on an import body (ADR 027 §5). PHP and nginx accept 50 MB, so the app enforces
 *  it; a chunked request has no `Content-Length`, so the body itself is measured too. */
class LimitSyncPayload
{
    public const MAX_BYTES = 10 * 1024 * 1024;

    public function handle(Request $request, Closure $next): Response
    {
        $declared = $request->header('Content-Length');
        abort_if(
            (is_numeric($declared) && (int) $declared > self::MAX_BYTES) || strlen($request->getContent()) > self::MAX_BYTES,
            413,
            'The payload is larger than 10 MB.',
        );

        return $next($request);
    }
}
