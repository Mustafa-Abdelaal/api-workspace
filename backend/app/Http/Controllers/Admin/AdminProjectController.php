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

    public function index(): AnonymousResourceCollection
    {
        return AdminProjectResource::collection($this->projectService->listAllForAdmin());
    }

    public function verify(SetProjectVerifiedRequest $request, string $project): AdminProjectResource
    {
        $project = $this->projectService->findAnyForAdmin($project);
        $updated = $this->projectService->setVerified($project, $request->boolean('is_verified'));

        return new AdminProjectResource($updated);
    }

    public function members(string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findAny($project);

        return ProjectMemberResource::collection($this->projectMemberService->list($project));
    }
}
