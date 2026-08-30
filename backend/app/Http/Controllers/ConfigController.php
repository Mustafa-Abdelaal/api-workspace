<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;

class ConfigController extends BaseController
{
    public function __invoke(): JsonResponse
    {
        return response()->json([
            'registration_enabled' => config('app.registration_enabled', false),
        ]);
    }
}
