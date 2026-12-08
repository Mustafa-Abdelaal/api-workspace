<?php

namespace App\Http\Middleware;

use App\Models\PersonalAccessToken;
use App\Services\IamSessionService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Runs after `auth:sanctum`: ends a Login with iSupply session IAM no longer stands behind. */
class RefreshIamSession
{
    public function __construct(private readonly IamSessionService $iamSessionService) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $token = $user?->currentAccessToken();

        // A test's `actingAs` token has no key: there is no stored session to look for.
        if ($token instanceof PersonalAccessToken && is_string($token->getKey())) {
            $ended = $this->iamSessionService->check($user, $token);

            if ($ended) {
                return response()->json(['message' => $ended->message(), 'reason' => $ended->value], 401);
            }
        }

        return $next($request);
    }
}
