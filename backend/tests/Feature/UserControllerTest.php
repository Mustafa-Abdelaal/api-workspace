<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class UserControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_search_returns_matching_users(): void
    {
        $actor = User::factory()->create(['name' => 'Alice Smith', 'email' => 'alice@example.com']);
        User::factory()->create(['name' => 'Bob Jones', 'email' => 'bob@example.com']);
        User::factory()->create(['name' => 'Charlie', 'email' => 'charlie@example.com']);

        $response = $this->actingAs($actor)->getJson('/api/users?q=bob');

        $response->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.name', 'Bob Jones')
            ->assertJsonStructure(['data' => [['id', 'name', 'email']]]);
    }

    public function test_search_matches_by_email(): void
    {
        $actor = User::factory()->create();
        User::factory()->create(['name' => 'Dave', 'email' => 'dave@acme.com']);

        $response = $this->actingAs($actor)->getJson('/api/users?q=acme');

        $response->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.email', 'dave@acme.com');
    }

    public function test_search_is_case_insensitive(): void
    {
        $actor = User::factory()->create();
        User::factory()->create(['name' => 'Eve', 'email' => 'eve@example.com']);

        $response = $this->actingAs($actor)->getJson('/api/users?q=EVE');

        $response->assertStatus(200)
            ->assertJsonCount(1, 'data');
    }

    public function test_search_requires_minimum_two_characters(): void
    {
        $actor = User::factory()->create();

        $this->actingAs($actor)->getJson('/api/users?q=a')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['q']);
    }

    public function test_search_requires_authentication(): void
    {
        $this->getJson('/api/users?q=alice')->assertStatus(401);
    }

    public function test_search_returns_empty_when_no_match(): void
    {
        $actor = User::factory()->create();
        User::factory()->create(['name' => 'Frank', 'email' => 'frank@example.com']);

        $response = $this->actingAs($actor)->getJson('/api/users?q=zzz');

        $response->assertStatus(200)
            ->assertJsonCount(0, 'data');
    }
}
