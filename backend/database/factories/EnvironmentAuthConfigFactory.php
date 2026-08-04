<?php

namespace Database\Factories;

use App\Models\Environment;
use App\Models\EnvironmentAuthConfig;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<EnvironmentAuthConfig>
 */
class EnvironmentAuthConfigFactory extends Factory
{
    public function definition(): array
    {
        return [
            'environment_id' => Environment::factory(),
            'login_endpoint_id' => null,
            'token_path' => null,
            'username' => null,
            'password' => null,
            'token_variable_key' => 'access_token',
        ];
    }
}
