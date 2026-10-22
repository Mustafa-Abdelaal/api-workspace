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
            // unique(): (project_id, key) is a unique index, so two random words colliding in one
            // project failed count(3)->create() about once in 60 runs.
            'key' => $this->faker->unique()->word(),
            'value' => $this->faker->word(),
            'order' => 0,
        ];
    }
}
