<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

// The Postman request the "Enrich synced endpoints" import paired an endpoint with (ADR 038 §6):
// `postman_item_id`, additive and nullable on EndpointResource, written only through an update.
class EndpointPostmanItemIdTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Project $project;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = User::factory()->create();
        $this->project = $this->createOwnedProject($this->owner);
    }

    public function test_update_sets_and_clears_the_paired_postman_item(): void
    {
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);

        $this->actingAs($this->owner)
            ->patchJson("/api/endpoints/{$endpoint->id}", ['postman_item_id' => '7c1e-item'])
            ->assertStatus(200)
            ->assertJsonPath('data.postman_item_id', '7c1e-item');
        $this->assertSame('7c1e-item', $endpoint->fresh()->postman_item_id);

        $this->actingAs($this->owner)
            ->patchJson("/api/endpoints/{$endpoint->id}", ['postman_item_id' => null])
            ->assertStatus(200)
            ->assertJsonPath('data.postman_item_id', null);
        $this->assertNull($endpoint->fresh()->postman_item_id);
    }

    public function test_the_pairing_is_null_by_default_and_survives_other_updates(): void
    {
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);

        $this->actingAs($this->owner)
            ->getJson("/api/endpoints/{$endpoint->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.postman_item_id', null);

        $endpoint->update(['postman_item_id' => 'kept']);
        $this->actingAs($this->owner)
            ->patchJson("/api/endpoints/{$endpoint->id}", ['notes' => 'Ours'])
            ->assertStatus(200)
            ->assertJsonPath('data.postman_item_id', 'kept');
    }

    public function test_a_duplicate_is_not_paired(): void
    {
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id, 'postman_item_id' => 'paired']);

        $this->actingAs($this->owner)
            ->postJson("/api/endpoints/{$endpoint->id}/duplicate")
            ->assertStatus(201)
            ->assertJsonPath('data.postman_item_id', null);
    }

    public function test_update_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);

        $this->patchJson("/api/endpoints/{$endpoint->id}", ['postman_item_id' => 'x'])->assertStatus(401);
        $this->assertNull($endpoint->fresh()->postman_item_id);
    }

    public function test_update_returns_404_for_another_users_endpoint(): void
    {
        $other = User::factory()->create();
        $endpoint = Endpoint::factory()->create(['project_id' => $this->createOwnedProject($other)->id]);

        $this->actingAs($this->owner)
            ->patchJson("/api/endpoints/{$endpoint->id}", ['postman_item_id' => 'x'])
            ->assertStatus(404);
        $this->assertNull($endpoint->fresh()->postman_item_id);
    }

    public function test_the_paired_item_must_be_short_text(): void
    {
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);

        foreach ([str_repeat('a', 256), ['nested']] as $value) {
            $this->actingAs($this->owner)
                ->patchJson("/api/endpoints/{$endpoint->id}", ['postman_item_id' => $value])
                ->assertStatus(422)
                ->assertJsonValidationErrors(['postman_item_id']);
        }
        $this->assertNull($endpoint->fresh()->postman_item_id);
    }
}
