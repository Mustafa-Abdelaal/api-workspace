<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\BaseController;
use App\Services\ProjectService;
use Illuminate\Http\JsonResponse;

class AdminProjectController extends BaseController
{
    public function __construct(private readonly ProjectService $projectService) {}

    public function index(): JsonResponse
    {
        $projects = $this->projectService->listAllForAdmin();

        return response()->json([
            'data' => $projects->map(fn ($project) => [
                'id' => $project->id,
                'name' => $project->name,
            ]),
        ]);
    }
}
