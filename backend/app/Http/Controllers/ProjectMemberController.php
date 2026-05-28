<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\ProjectMemberDTO;
use App\Http\Requests\StoreProjectMemberRequest;
use App\Http\Requests\UpdateProjectMemberRequest;
use App\Http\Resources\ProjectMemberResource;
use App\Services\ProjectMemberService;
use App\Services\ProjectService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class ProjectMemberController extends BaseController
{
    public function __construct(
        private readonly ProjectMemberService $projectMemberService,
        private readonly ProjectService $projectService,
    ) {}

    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return ProjectMemberResource::collection(
            $this->projectMemberService->list($project)
        );
    }

    public function store(StoreProjectMemberRequest $request, string $project): JsonResponse
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $member = $this->projectMemberService->create(
            $project,
            $request->user(),
            ProjectMemberDTO::fromArray($request->validated())
        );
        $resource = new ProjectMemberResource($member);

        return $resource->response()->setStatusCode(201);
    }

    public function update(UpdateProjectMemberRequest $request, string $member): ProjectMemberResource
    {
        $member = $this->projectMemberService->findWithOwnerCheck($request->user(), $member);
        $updated = $this->projectMemberService->update(
            $member,
            $request->user(),
            ProjectMemberDTO::fromArray($request->validated())
        );

        return new ProjectMemberResource($updated);
    }

    public function destroy(Request $request, string $member): Response
    {
        $member = $this->projectMemberService->findWithOwnerCheck($request->user(), $member);
        $this->projectMemberService->delete($member, $request->user());

        return response()->noContent();
    }
}
