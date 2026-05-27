<?php

namespace Database\Factories;

use App\Enums\FieldType;
use App\Models\Field;
use App\Models\Resource;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Field>
 */
class FieldFactory extends Factory
{
    public function definition(): array
    {
        return [
            'fieldable_id' => Resource::factory(),
            'fieldable_type' => Resource::class,
            'name' => fake()->word(),
            'type' => fake()->randomElement(FieldType::cases())->value,
            'required' => fake()->boolean(),
            'nullable' => fake()->boolean(),
            'default_value' => null,
            'example' => null,
            'enum_values' => null,
        ];
    }
}
