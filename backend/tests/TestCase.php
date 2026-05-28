<?php

namespace Tests;

use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function createOwnedProject(User $user, array $attributes = []): Project
    {
        $project = Project::factory()->create(['created_by' => $user->id, ...$attributes]);
        ProjectMember::factory()->owner()->create([
            'project_id' => $project->id,
            'user_id' => $user->id,
        ]);

        return $project;
    }
}
