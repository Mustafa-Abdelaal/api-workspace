<?php

namespace Database\Factories;

use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ProjectIntegration>
 */
class ProjectIntegrationFactory extends Factory
{
    public function definition(): array
    {
        $token = 'pbi_'.str_repeat('a', 36).'test';

        return [
            'project_id' => Project::factory(),
            'key' => $this->faker->unique()->regexify('[a-z][a-z0-9]{5,10}'),
            'token_hash' => hash('sha256', $token),
            'token_last_four' => substr($token, -4),
            'created_by' => User::factory(),
        ];
    }
}
