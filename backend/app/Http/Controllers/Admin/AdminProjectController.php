<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\BaseController;
use App\Http\Requests\Admin\SetProjectVerifiedRequest;
use App\Http\Resources\AdminProjectResource;
use App\Http\Resources\ProjectMemberResource;
use App\Services\ProjectMemberService;
use App\Services\ProjectService;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class AdminProjectController extends BaseController
{
    public function __construct(
        private readonly ProjectService $projectService,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    /**
     * List every project (admin).
     *
     * Returns all projects of the instance with their owners, for the admin pages. Only admin
     * accounts may call it; everyone else gets 403.
     */
    public function index(): AnonymousResourceCollection
    {
        return AdminProjectResource::collection($this->projectService->listAllForAdmin());
    }

    /**
     * Mark a project verified (admin).
     *
     * Sets or clears the verified flag the admin pages show on a project. Only admin accounts may
     * call it; everyone else gets 403.
     */
    public function verify(SetProjectVerifiedRequest $request, string $project): AdminProjectResource
    {
        $project = $this->projectService->findAnyForAdmin($project);
        $updated = $this->projectService->setVerified($project, $request->boolean('is_verified'));

        return new AdminProjectResource($updated);
    }

    /**
     * List a project's members (admin).
     *
     * Returns the members of any project with their roles, for the admin pages. Only admin
     * accounts may call it; everyone else gets 403.
     */
    public function members(string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findAny($project);

        return ProjectMemberResource::collection($this->projectMemberService->list($project));
    }
}
