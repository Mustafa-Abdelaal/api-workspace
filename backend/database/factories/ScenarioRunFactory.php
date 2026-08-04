<?php

namespace Database\Factories;

use App\Models\ScenarioRun;
use App\Models\ScenarioSuite;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ScenarioRun>
 */
class ScenarioRunFactory extends Factory
{
    public function definition(): array
    {
        $startedAt = fake()->dateTimeBetween('-1 day', '-1 minute');
        $finishedAt = (clone $startedAt)->modify('+'.fake()->numberBetween(1, 5).' seconds');

        return [
            'scenario_suite_id' => ScenarioSuite::factory(),
            'created_by' => User::factory(),
            'passed' => fake()->boolean(),
            'started_at' => $startedAt,
            'finished_at' => $finishedAt,
            'steps' => [],
            'thread_variables' => [],
        ];
    }
}
