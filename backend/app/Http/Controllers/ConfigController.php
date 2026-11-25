<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;

class ConfigController extends BaseController
{
    /**
     * Show public instance settings.
     *
     * Returns what the sign-in screen needs before anyone has a token, such as whether
     * registration is open. No token is needed.
     */
    public function __invoke(): JsonResponse
    {
        return response()->json([
            'registration_enabled' => config('app.registration_enabled', false),
        ]);
    }
}
