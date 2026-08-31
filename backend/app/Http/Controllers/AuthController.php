<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\LoginDTO;
use App\DataTransferObjects\RegisterDTO;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\RegisterRequest;
use App\Http\Resources\UserResource;
use App\Services\AuthService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class AuthController extends BaseController
{
    public function __construct(private readonly AuthService $authService) {}

    public function register(RegisterRequest $request): JsonResponse
    {
        if (! config('app.registration_enabled', false)) {
            return response()->json(['message' => 'Registration is closed.'], 403);
        }

        $result = $this->authService->register(RegisterDTO::fromArray($request->validated()));

        return response()->json([
            'user' => new UserResource($result['user']),
            'token' => $result['token'],
            'access_token' => $result['access_token'],
        ], 201);
    }

    public function login(LoginRequest $request): JsonResponse
    {
        $result = $this->authService->login(LoginDTO::fromArray($request->validated()));

        return response()->json([
            'user' => new UserResource($result['user']),
            'token' => $result['token'],
            'access_token' => $result['access_token'],
        ]);
    }

    public function logout(): Response
    {
        // Intentionally does not revoke the token: it's a reusable login credential
        // (AuthService::resolveUserFromToken()), not a session — logging out here
        // only ends this client's local session, not the token's validity.
        return response()->noContent();
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json([
            'user' => new UserResource($request->user()),
        ]);
    }
}
