<?php

namespace Database\Factories;

use App\Models\Project;
use App\Models\User;
use App\Models\VariableOverride;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<VariableOverride>
 */
class VariableOverrideFactory extends Factory
{
    public function definition(): array
    {
        return [
            'project_id' => Project::factory(),
            'user_id' => User::factory(),
            'environment_id' => null,
            'key' => fake()->unique()->word(),
            'value' => fake()->word(),
        ];
    }
}
