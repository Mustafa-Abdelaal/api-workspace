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

    /**
     * List a project's members.
     *
     * Returns the project's members with their roles and whether each may edit. Any member of the
     * project can read it; a project you are not a member of answers 404.
     */
    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return ProjectMemberResource::collection(
            $this->projectMemberService->list($project, $request->user())
        );
    }

    /**
     * Add a member.
     *
     * Adds an existing account by user id, or invites a new one by name and email, who gets a
     * temporary password by email. Only the project owner may do it; someone already in the
     * project answers 422.
     */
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

    /**
     * Change a member's role.
     *
     * Changes the member's role or their edit right. The owner's role cannot be changed (422).
     * Only the project owner may do it.
     */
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

    /**
     * Remove a member.
     *
     * Removes the member and their private local work and personal sync codes in the project. The
     * owner cannot be removed (422). Only the project owner may do it.
     */
    public function destroy(Request $request, string $member): Response
    {
        $member = $this->projectMemberService->findWithOwnerCheck($request->user(), $member);
        $this->projectMemberService->delete($member, $request->user());

        return response()->noContent();
    }
}
