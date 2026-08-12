<?php

namespace Database\Factories;

use App\Models\Endpoint;
use App\Models\RequestHistoryEntry;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<RequestHistoryEntry>
 */
class RequestHistoryEntryFactory extends Factory
{
    public function definition(): array
    {
        return [
            'endpoint_id' => Endpoint::factory(),
            'method' => 'GET',
            'url' => fake()->url(),
            'request_headers' => null,
            'request_body' => null,
            'response_status_code' => 200,
            'response_headers' => null,
            'response_body' => null,
            'duration_ms' => fake()->numberBetween(10, 500),
        ];
    }
}
