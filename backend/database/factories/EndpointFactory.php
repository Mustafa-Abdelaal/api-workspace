<?php

namespace Database\Factories;

use App\Enums\AuthType;
use App\Enums\HttpMethod;
use App\Models\Endpoint;
use App\Models\Project;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Endpoint>
 */
class EndpointFactory extends Factory
{
    public function definition(): array
    {
        return [
            'project_id' => Project::factory(),
            'method' => fake()->randomElement(HttpMethod::cases())->value,
            'path' => '/api/'.fake()->word(),
            'description' => fake()->optional()->sentence(),
            'auth_type' => AuthType::Inherit,
            'auth_config' => null,
        ];
    }
}
