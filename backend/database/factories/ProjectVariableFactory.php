<?php

namespace Database\Factories;

use App\Models\Project;
use App\Models\ProjectVariable;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ProjectVariable>
 */
class ProjectVariableFactory extends Factory
{
    public function definition(): array
    {
        return [
            'project_id' => Project::factory(),
            'key' => fake()->unique()->word(),
            'value' => fake()->url(),
        ];
    }
}
