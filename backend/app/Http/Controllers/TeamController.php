<?php

namespace App\Http\Controllers;

use App\Http\Resources\TeamResource;
use App\Services\TeamService;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class TeamController extends BaseController
{
    public function __construct(private readonly TeamService $teamService) {}

    /**
     * List teams.
     *
     * Returns the instance's teams, the groups that accounts can belong to.
     */
    public function index(): AnonymousResourceCollection
    {
        return TeamResource::collection($this->teamService->list());
    }
}
