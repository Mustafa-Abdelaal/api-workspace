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

    public function index(): JsonResponse
    {
        $users = $this->adminUserService->list();

        return response()->json(['data' => AdminUserResource::collection($users)]);
    }

    public function store(CreateAdminUserRequest $request): JsonResponse
    {
        $user = $this->adminUserService->create(
            CreateAdminUserDTO::fromArray($request->validated()),
        );

        $resource = new AdminUserResource($user);

        return $resource->response()->setStatusCode(201);
    }

    public function destroy(Request $request, User $user): Response
    {
        $this->adminUserService->delete($user, $request->user());

        return response()->noContent();
    }
}
