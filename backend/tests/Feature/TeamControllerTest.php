<?php

namespace Tests\Feature;

use App\Models\Team;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TeamControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/teams
    // -------------------------------------------------------------------------

    public function test_index_returns_all_teams(): void
    {
        Team::factory()->create(['name' => 'Backend']);
        Team::factory()->create(['name' => 'Frontend']);
        Team::factory()->create(['name' => 'QA']);

        $user = User::factory()->create();

        $response = $this->actingAs($user)->getJson('/api/teams');

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data')
            ->assertJsonStructure([
                'data' => [['id', 'name', 'created_at', 'updated_at']],
            ]);

        $names = collect($response->json('data'))->pluck('name')->sort()->values()->all();
        $this->assertSame(['Backend', 'Frontend', 'QA'], $names);
    }

    public function test_index_returns_empty_collection_when_no_teams(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->getJson('/api/teams')
            ->assertStatus(200)
            ->assertJsonCount(0, 'data');
    }

    public function test_index_requires_authentication(): void
    {
        $this->getJson('/api/teams')->assertStatus(401);
    }

    public function test_index_serializes_team_id_as_ulid(): void
    {
        Team::factory()->create(['name' => 'Backend']);
        $user = User::factory()->create();

        $response = $this->actingAs($user)->getJson('/api/teams');

        $this->assertMatchesRegularExpression(
            '/^[0-9A-HJKMNP-TV-Z]{26}$/i',
            $response->json('data.0.id')
        );
    }
}
