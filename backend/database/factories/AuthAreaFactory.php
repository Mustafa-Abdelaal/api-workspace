<?php

namespace Database\Factories;

use App\Models\AuthArea;
use App\Models\Project;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<AuthArea>
 */
class AuthAreaFactory extends Factory
{
    public function definition(): array
    {
        return [
            'project_id' => Project::factory(),
            'name' => fake()->words(2, true),
            'position' => 1,
            'is_default' => false,
        ];
    }
}
