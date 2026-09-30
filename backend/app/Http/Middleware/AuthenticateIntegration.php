<?php

namespace App\Http\Middleware;

use App\Services\ProjectIntegrationService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** The push authenticates as an integration, not a user (ADR 027 §3–§4): an unknown key and a
 *  wrong or missing token get the same 401, so keys can't be probed. */
class AuthenticateIntegration
{
    public function __construct(
        private readonly ProjectIntegrationService $projectIntegrationService,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $integration = $this->projectIntegrationService->authenticate(
            (string) $request->route('key'),
            $request->bearerToken(),
        );
        abort_if($integration === null, 401, 'Unknown integration or invalid token.');

        $request->attributes->set('integration', $integration);

        return $next($request);
    }
}
