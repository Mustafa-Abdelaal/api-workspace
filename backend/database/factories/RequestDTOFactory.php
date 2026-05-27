<?php

namespace Database\Factories;

use App\Models\Endpoint;
use App\Models\RequestDTO;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<RequestDTO>
 */
class RequestDTOFactory extends Factory
{
    protected $model = RequestDTO::class;

    public function definition(): array
    {
        return [
            'endpoint_id' => Endpoint::factory(),
            'description' => fake()->optional()->sentence(),
        ];
    }
}
