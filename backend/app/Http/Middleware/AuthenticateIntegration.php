<?php

namespace App\Http\Middleware;

use App\Services\IntegrationUserTokenService;
use App\Services\ProjectIntegrationService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** The push authenticates with either kind of sync code (ADR 027 §3–§4, ADR 037 §2): the project
 *  code acts as the integration, a personal code (`pbu_`) as its member. An unknown key and a wrong
 *  or missing code get the same 401, so keys can't be probed. */
class AuthenticateIntegration
{
    public function __construct(
        private readonly ProjectIntegrationService $projectIntegrationService,
        private readonly IntegrationUserTokenService $integrationUserTokenService,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $key = (string) $request->route('key');
        $token = $request->bearerToken();

        if ($token !== null && str_starts_with($token, IntegrationUserTokenService::PREFIX)) {
            $userToken = $this->integrationUserTokenService->authenticate($key, $token);
            abort_if($userToken === null, 401, 'Unknown integration or invalid token.');
            $request->attributes->set('integration', $userToken->integration);
            $request->attributes->set('integrationUserToken', $userToken);

            return $next($request);
        }

        $integration = $this->projectIntegrationService->authenticate($key, $token);
        abort_if($integration === null, 401, 'Unknown integration or invalid token.');

        $request->attributes->set('integration', $integration);

        return $next($request);
    }
}
