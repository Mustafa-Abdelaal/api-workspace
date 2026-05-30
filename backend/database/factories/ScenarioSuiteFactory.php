<?php

namespace Database\Factories;

use App\Models\Project;
use App\Models\ScenarioSuite;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ScenarioSuite>
 */
class ScenarioSuiteFactory extends Factory
{
    public function definition(): array
    {
        return [
            'project_id' => Project::factory(),
            'created_by' => User::factory(),
            'name' => fake()->words(3, true),
            'description' => fake()->optional()->sentence(),
            'thread_count' => fake()->numberBetween(1, 10),
            'delay_ms' => fake()->numberBetween(0, 500),
        ];
    }
}
