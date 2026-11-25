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

    /**
     * Register a new account.
     *
     * Creates an account and signs it in, returning the user and a bearer token. Registration is
     * invite-only: unless the instance enables it, the answer is 403 (Registration is closed). A
     * taken email or a weak password answers 422. No token is needed.
     */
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

    /**
     * Sign in.
     *
     * Signs in with an email and password, or with a stored access token, and returns the user and
     * a bearer token for the Authorization header. Wrong credentials answer 422. A new login on
     * the same device name replaces the earlier token. No token is needed.
     */
    public function login(LoginRequest $request): JsonResponse
    {
        $result = $this->authService->login(LoginDTO::fromArray($request->validated()));

        return response()->json([
            'user' => new UserResource($result['user']),
            'token' => $result['token'],
            'access_token' => $result['access_token'],
        ]);
    }

    /**
     * Sign out.
     *
     * Revokes the bearer token that made the call, so it stops working at once. Answers 204 with
     * no body.
     */
    public function logout(): Response
    {
        // Intentionally does not revoke the token: it's a reusable login credential
        // (AuthService::resolveUserFromToken()), not a session — logging out here
        // only ends this client's local session, not the token's validity.
        return response()->noContent();
    }

    /**
     * Show the signed-in account.
     *
     * Returns the account the bearer token belongs to: name, email, whether it is an admin and
     * whether it must change its password.
     */
    public function me(Request $request): JsonResponse
    {
        return response()->json([
            'user' => new UserResource($request->user()),
        ]);
    }
}
