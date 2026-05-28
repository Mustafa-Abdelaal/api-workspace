<?php

namespace App\Http\Controllers;

use App\Http\Resources\TeamResource;
use App\Services\TeamService;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class TeamController extends BaseController
{
    public function __construct(private readonly TeamService $teamService) {}

    public function index(): AnonymousResourceCollection
    {
        return TeamResource::collection($this->teamService->list());
    }
}
