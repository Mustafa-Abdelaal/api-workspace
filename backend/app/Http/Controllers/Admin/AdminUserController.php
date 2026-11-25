<?php

namespace App\Http\Controllers\Admin;

use App\DataTransferObjects\CreateAdminUserDTO;
use App\Http\Controllers\BaseController;
use App\Http\Requests\Admin\CreateAdminUserRequest;
use App\Http\Resources\AdminUserResource;
use App\Models\User;
use App\Services\AdminUserService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class AdminUserController extends BaseController
{
    public function __construct(private readonly AdminUserService $adminUserService) {}

    /**
     * List every account (admin).
     *
     * Returns all accounts of the instance with the projects they belong to. Only admin accounts
     * may call it; everyone else gets 403.
     */
    public function index(): JsonResponse
    {
        $users = $this->adminUserService->list();

        return response()->json(['data' => AdminUserResource::collection($users)]);
    }

    /**
     * Create an account (admin).
     *
     * Creates an account with the given email and password, optionally adding it to a project with
     * a role. Registration is invite-only, so this is how an admin adds someone. Only admin
     * accounts may call it; a taken email answers 422.
     */
    public function store(CreateAdminUserRequest $request): JsonResponse
    {
        $user = $this->adminUserService->create(
            CreateAdminUserDTO::fromArray($request->validated()),
        );

        $resource = new AdminUserResource($user);

        return $resource->response()->setStatusCode(201);
    }

    /**
     * Delete an account (admin).
     *
     * Deletes an account together with its private local work in every project. You cannot delete
     * your own account (422). Only admin accounts may call it.
     */
    public function destroy(Request $request, User $user): Response
    {
        $this->adminUserService->delete($user, $request->user());

        return response()->noContent();
    }
}
