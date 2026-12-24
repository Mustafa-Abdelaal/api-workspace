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
     * taken email or a weak password answers 422. Limited to 60 requests a minute per client address
     * (429). No token is needed.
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
     * a bearer token for the Authorization header. Wrong credentials answer 422, as does either
     * way in for an account linked to iSupply while Login with iSupply is on. A new login on the
     * same device name replaces the earlier token. Limited to 10 requests a minute per email and
     * client address, and 120 per client address (429). No token is needed.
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
     * A Login with iSupply session is revoked and answers 200 with `iam_logout_url`: open it in
     * the browser that signed in, adding `post_logout_redirect_uri`, to end the iSupply session
     * too. Any other sign-in answers 204 with no body and its token stays valid, since it can
     * also be used to sign in again.
     */
    public function logout(Request $request): JsonResponse|Response
    {
        $iamLogoutUrl = $this->authService->logout($request->user());

        return $iamLogoutUrl === null
            ? response()->noContent()
            : response()->json(['iam_logout_url' => $iamLogoutUrl]);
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
