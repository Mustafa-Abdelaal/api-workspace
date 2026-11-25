<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class HealthController extends BaseController
{
    /**
     * Check the API is up.
     *
     * Answers 200 with a small status body when the application responds. Used by deploy checks.
     * No token is needed.
     */
    public function __invoke(): JsonResponse
    {
        $db = 'error';
        try {
            DB::connection()->getPdo();
            $db = 'ok';
        } catch (\Throwable) {
            // DB still warming up (cold start on a database that spins down when idle)
        }

        return response()->json([
            'status' => 'ok',
            'db' => $db,
            'timestamp' => now()->toIso8601String(),
        ]);
    }
}
