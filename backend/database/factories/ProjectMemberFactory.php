<?php

namespace Database\Factories;

use App\Enums\ProjectRole;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ProjectMember>
 */
class ProjectMemberFactory extends Factory
{
    public function definition(): array
    {
        return [
            'project_id' => Project::factory(),
            'user_id' => User::factory(),
            'role' => ProjectRole::Owner,
        ];
    }

    public function owner(): static
    {
        return $this->state(['role' => ProjectRole::Owner]);
    }

    public function backend(): static
    {
        return $this->state(['role' => ProjectRole::Backend]);
    }

    public function frontend(): static
    {
        return $this->state(['role' => ProjectRole::Frontend]);
    }

    public function qa(): static
    {
        return $this->state(['role' => ProjectRole::Qa]);
    }
}
