<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\ChangePasswordDTO;
use App\DataTransferObjects\UpdateProfileDTO;
use App\Http\Requests\Auth\ChangePasswordRequest;
use App\Http\Requests\Auth\UpdateProfileRequest;
use App\Http\Resources\UserResource;
use App\Services\AuthService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class ProfileController extends BaseController
{
    public function __construct(private readonly AuthService $authService) {}

    /**
     * Update your profile.
     *
     * Changes the signed-in account's name or email. A taken email answers 422.
     */
    public function update(UpdateProfileRequest $request): JsonResponse
    {
        $user = $this->authService->updateProfile(
            $request->user(),
            UpdateProfileDTO::fromArray($request->validated()),
        );

        return response()->json(['user' => new UserResource($user)]);
    }

    /**
     * Change your password.
     *
     * Sets a new password after checking the current one; a wrong current password answers 422.
     */
    public function changePassword(ChangePasswordRequest $request): Response
    {
        $this->authService->changePassword(
            $request->user(),
            ChangePasswordDTO::fromArray($request->validated()),
        );

        return response()->noContent();
    }

    /**
     * Regenerate your access token.
     *
     * Creates a new personal access token for signing in by token and returns it once; the old
     * token stops working. A Login with iSupply session stays one on the new token.
     */
    public function regenerateToken(Request $request): JsonResponse
    {
        return response()->json($this->authService->regenerateToken($request->user()));
    }
}
