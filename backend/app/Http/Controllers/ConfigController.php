<?php

namespace App\Http\Controllers;

use App\Services\IamSignInService;
use Illuminate\Http\JsonResponse;

class ConfigController extends BaseController
{
    /**
     * Show public instance settings.
     *
     * Returns what the sign-in screen needs before anyone has a token, such as whether
     * registration is open and whether Login with iSupply is offered. No token is needed.
     */
    public function __invoke(IamSignInService $iamSignInService): JsonResponse
    {
        return response()->json([
            'registration_enabled' => config('app.registration_enabled', false),
            'iam_sso' => $iamSignInService->publicConfig(),
        ]);
    }
}
