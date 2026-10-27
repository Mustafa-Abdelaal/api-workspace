<?php

namespace Database\Factories;

use App\Models\AuthArea;
use App\Models\AuthLogin;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<AuthLogin>
 */
class AuthLoginFactory extends Factory
{
    public function definition(): array
    {
        return [
            'auth_area_id' => AuthArea::factory(),
            'name' => fake()->word(),
            'position' => 0,
            'auth_type' => 'bearer',
            'auth_config' => null,
            'token_variable_key' => 'token_'.Str::lower(Str::random(8)),
        ];
    }
}
