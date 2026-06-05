<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;

class HealthController extends BaseController
{
    public function __invoke(): JsonResponse
    {
        return response()->json([
            'status' => 'ok',
            'timestamp' => now()->toIso8601String(),
        ]);
    }
}
