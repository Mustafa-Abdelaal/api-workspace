<?php

namespace Database\Factories;

use App\Models\IntegrationUserToken;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<IntegrationUserToken>
 */
class IntegrationUserTokenFactory extends Factory
{
    public function definition(): array
    {
        $token = 'pbu_'.$this->faker->unique()->regexify('[A-Za-z0-9]{36}').'test';

        return [
            'project_integration_id' => ProjectIntegration::factory(),
            'user_id' => User::factory(),
            'token_hash' => hash('sha256', $token),
            'token_last_four' => substr($token, -4),
        ];
    }
}
