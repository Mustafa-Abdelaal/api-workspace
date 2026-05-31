<?php

namespace Database\Factories;

use App\Models\Project;
use App\Models\ProjectDefaultHeader;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ProjectDefaultHeader>
 */
class ProjectDefaultHeaderFactory extends Factory
{
    public function definition(): array
    {
        return [
            'project_id' => Project::factory(),
            'key' => $this->faker->word(),
            'value' => $this->faker->word(),
            'order' => 0,
        ];
    }
}
