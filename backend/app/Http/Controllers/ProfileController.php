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

    public function update(UpdateProfileRequest $request): JsonResponse
    {
        $user = $this->authService->updateProfile(
            $request->user(),
            UpdateProfileDTO::fromArray($request->validated()),
        );

        return response()->json(['user' => new UserResource($user)]);
    }

    public function changePassword(ChangePasswordRequest $request): Response
    {
        $this->authService->changePassword(
            $request->user(),
            ChangePasswordDTO::fromArray($request->validated()),
        );

        return response()->noContent();
    }

    public function regenerateToken(Request $request): JsonResponse
    {
        $token = $this->authService->regenerateToken($request->user());

        return response()->json(['token' => $token]);
    }
}
