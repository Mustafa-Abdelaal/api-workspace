<?php

namespace Tests\Feature;

use App\Models\ConcurrencyFixture;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ConcurrencyFixtureControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // POST /api/concurrency-fixtures
    // -------------------------------------------------------------------------

    public function test_store_creates_fixture_and_returns_201(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/concurrency-fixtures', [
            'slots_remaining' => 1,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.slots_remaining', 1)
            ->assertJsonStructure(['data' => ['id', 'slots_remaining', 'created_at', 'updated_at']]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('concurrency_fixtures', [
            'id' => $response->json('data.id'),
            'created_by' => $user->id,
            'slots_remaining' => 1,
        ]);
    }

    public function test_store_requires_authentication(): void
    {
        $this->postJson('/api/concurrency-fixtures', ['slots_remaining' => 1])
            ->assertStatus(401);
    }

    public function test_store_requires_slots_remaining(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->postJson('/api/concurrency-fixtures', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['slots_remaining']);
    }

    public function test_store_rejects_zero_slots_remaining(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->postJson('/api/concurrency-fixtures', ['slots_remaining' => 0])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['slots_remaining']);
    }

    public function test_store_rejects_non_integer_slots_remaining(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->postJson('/api/concurrency-fixtures', ['slots_remaining' => 'many'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['slots_remaining']);
    }

    // -------------------------------------------------------------------------
    // GET /api/concurrency-fixtures/{concurrencyFixture}
    // -------------------------------------------------------------------------

    public function test_show_returns_owned_fixture(): void
    {
        $user = User::factory()->create();
        $fixture = ConcurrencyFixture::factory()->create(['created_by' => $user->id, 'slots_remaining' => 5]);

        $this->actingAs($user)
            ->getJson("/api/concurrency-fixtures/{$fixture->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.id', $fixture->id)
            ->assertJsonPath('data.slots_remaining', 5);
    }

    public function test_show_returns_404_for_another_users_fixture(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $fixture = ConcurrencyFixture::factory()->create(['created_by' => $other->id]);

        $this->actingAs($user)
            ->getJson("/api/concurrency-fixtures/{$fixture->id}")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $fixture = ConcurrencyFixture::factory()->create();

        $this->getJson("/api/concurrency-fixtures/{$fixture->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/concurrency-fixtures/{concurrencyFixture}/claim
    // -------------------------------------------------------------------------

    public function test_claim_succeeds_and_decrements_slots(): void
    {
        $user = User::factory()->create();
        $fixture = ConcurrencyFixture::factory()->create(['created_by' => $user->id, 'slots_remaining' => 1]);

        $this->actingAs($user)
            ->postJson("/api/concurrency-fixtures/{$fixture->id}/claim")
            ->assertStatus(201)
            ->assertJsonPath('data.slots_remaining', 0);

        $this->assertDatabaseHas('concurrency_fixtures', ['id' => $fixture->id, 'slots_remaining' => 0]);
    }

    public function test_claim_returns_409_when_exhausted(): void
    {
        $user = User::factory()->create();
        $fixture = ConcurrencyFixture::factory()->create(['created_by' => $user->id, 'slots_remaining' => 0]);

        $this->actingAs($user)
            ->postJson("/api/concurrency-fixtures/{$fixture->id}/claim")
            ->assertStatus(409)
            ->assertJsonPath('data.slots_remaining', 0);

        $this->assertDatabaseHas('concurrency_fixtures', ['id' => $fixture->id, 'slots_remaining' => 0]);
    }

    public function test_sequential_claims_drain_to_zero_then_409(): void
    {
        $user = User::factory()->create();
        $fixture = ConcurrencyFixture::factory()->create(['created_by' => $user->id, 'slots_remaining' => 3]);

        $this->actingAs($user)->postJson("/api/concurrency-fixtures/{$fixture->id}/claim")->assertStatus(201);
        $this->actingAs($user)->postJson("/api/concurrency-fixtures/{$fixture->id}/claim")->assertStatus(201);
        $this->actingAs($user)->postJson("/api/concurrency-fixtures/{$fixture->id}/claim")->assertStatus(201);
        $this->actingAs($user)->postJson("/api/concurrency-fixtures/{$fixture->id}/claim")->assertStatus(409);

        $this->assertDatabaseHas('concurrency_fixtures', ['id' => $fixture->id, 'slots_remaining' => 0]);
    }

    public function test_claim_returns_404_for_another_users_fixture(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $fixture = ConcurrencyFixture::factory()->create(['created_by' => $other->id, 'slots_remaining' => 1]);

        $this->actingAs($user)
            ->postJson("/api/concurrency-fixtures/{$fixture->id}/claim")
            ->assertStatus(404);

        $this->assertDatabaseHas('concurrency_fixtures', ['id' => $fixture->id, 'slots_remaining' => 1]);
    }

    public function test_claim_requires_authentication(): void
    {
        $fixture = ConcurrencyFixture::factory()->create(['slots_remaining' => 1]);

        $this->postJson("/api/concurrency-fixtures/{$fixture->id}/claim")->assertStatus(401);
    }
}
