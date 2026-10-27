<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\AuthLoginDTO;
use App\Http\Requests\StoreAuthLoginRequest;
use App\Http\Requests\UpdateAuthLoginRequest;
use App\Http\Resources\AuthAreaResource;
use App\Http\Resources\AuthLoginResource;
use App\Services\AuthAreaService;
use App\Services\AuthLoginService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class AuthLoginController extends BaseController
{
    public function __construct(
        private readonly AuthLoginService $authLoginService,
        private readonly AuthAreaService $authAreaService,
    ) {}

    public function store(StoreAuthLoginRequest $request, string $authArea): JsonResponse
    {
        $login = $this->authLoginService->create(
            $this->authAreaService->findForUser($request->user(), $authArea),
            $request->user(),
            AuthLoginDTO::fromArray($request->validated())
        );
        $resource = new AuthLoginResource($login);

        return $resource->response()->setStatusCode(201);
    }

    public function update(UpdateAuthLoginRequest $request, string $authLogin): AuthLoginResource
    {
        $login = $this->authLoginService->update(
            $this->authLoginService->findForUser($request->user(), $authLogin),
            $request->user(),
            AuthLoginDTO::fromArray($request->validated())
        );

        return new AuthLoginResource($login);
    }

    public function destroy(Request $request, string $authLogin): Response
    {
        $this->authLoginService->delete(
            $this->authLoginService->findForUser($request->user(), $authLogin),
            $request->user()
        );

        return response()->noContent();
    }

    /** Makes this login the caller's active one in its area (ADR 039 §3); any member may switch. */
    public function activate(Request $request, string $authLogin): AuthAreaResource
    {
        return new AuthAreaResource($this->authAreaService->activate(
            $this->authLoginService->findForUser($request->user(), $authLogin),
            $request->user()
        ));
    }
}
