<?php

namespace Database\Factories;

use App\Models\Endpoint;
use App\Models\EndpointExample;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<EndpointExample>
 */
class EndpointExampleFactory extends Factory
{
    public function definition(): array
    {
        return [
            'endpoint_id' => Endpoint::factory(),
            'name' => fake()->words(3, true),
            'request_headers' => null,
            'request_query_params' => null,
            'request_body' => null,
            'response_status_code' => null,
            'response_body' => null,
            'order' => 0,
        ];
    }
}
