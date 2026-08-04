<?php

namespace Database\Factories;

use App\Models\ConcurrencyFixture;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ConcurrencyFixture>
 */
class ConcurrencyFixtureFactory extends Factory
{
    public function definition(): array
    {
        return [
            'created_by' => User::factory(),
            'slots_remaining' => fake()->numberBetween(1, 10),
        ];
    }
}
