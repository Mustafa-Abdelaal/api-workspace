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

    /**
     * Add a login to an auth area.
     *
     * Adds a named login with its credentials to the auth area. Secret values are stored encrypted
     * and shown masked afterwards. Needs the right to edit the project; a project you are not a
     * member of, or may not edit, answers 404.
     */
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

    /**
     * Update a login.
     *
     * Changes the login's name or credentials; fields left out stay as they are. Needs the right
     * to edit the project; a project you are not a member of, or may not edit, answers 404.
     */
    public function update(UpdateAuthLoginRequest $request, string $authLogin): AuthLoginResource
    {
        $login = $this->authLoginService->update(
            $this->authLoginService->findForUser($request->user(), $authLogin),
            $request->user(),
            AuthLoginDTO::fromArray($request->validated())
        );

        return new AuthLoginResource($login);
    }

    /**
     * Delete a login.
     *
     * Removes the login from its auth area and answers 204. Needs the right to edit the project; a
     * project you are not a member of, or may not edit, answers 404.
     */
    public function destroy(Request $request, string $authLogin): Response
    {
        $this->authLoginService->delete(
            $this->authLoginService->findForUser($request->user(), $authLogin),
            $request->user()
        );

        return response()->noContent();
    }

    /**
     * Switch your active login.
     *
     * Makes this login the signed-in member's active one in its auth area (ADR 039 §3). The choice is
     * per account and changes nothing for other members. Any member may switch, even without the
     * right to edit the project.
     */
    public function activate(Request $request, string $authLogin): AuthAreaResource
    {
        return new AuthAreaResource($this->authAreaService->activate(
            $this->authLoginService->findForUser($request->user(), $authLogin),
            $request->user()
        ));
    }
}
