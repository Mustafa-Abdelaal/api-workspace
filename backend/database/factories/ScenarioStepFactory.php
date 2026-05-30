<?php

namespace Database\Factories;

use App\Enums\HttpMethod;
use App\Models\ScenarioStep;
use App\Models\ScenarioSuite;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ScenarioStep>
 */
class ScenarioStepFactory extends Factory
{
    public function definition(): array
    {
        return [
            'scenario_suite_id' => ScenarioSuite::factory(),
            'sort_order' => 0,
            'label' => fake()->words(2, true),
            'method' => fake()->randomElement(HttpMethod::cases())->value,
            'url' => fake()->url(),
            'headers' => null,
            'body' => null,
            'assertions' => null,
        ];
    }
}
