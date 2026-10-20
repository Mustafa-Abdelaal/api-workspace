<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

// The team's notes on an endpoint (ADR 038 §3, F24c): `notes` and `field_notes`, keyed
// `body:<dotted path>`, `query:<key>`, `header:<key>`. Additive on EndpointResource.
class EndpointNotesTest extends TestCase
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

    // -------------------------------------------------------------------------
    // 2xx
    // -------------------------------------------------------------------------

    public function test_update_sets_and_clears_the_notes(): void
    {
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);
        $fieldNotes = ['body:address.city' => 'Billing city', 'query:page' => 'From 1', 'header:X-Tenant' => 'The tenant slug'];

        $this->actingAs($this->owner)
            ->putJson("/api/endpoints/{$endpoint->id}", ['notes' => 'Call after onboarding.', 'field_notes' => $fieldNotes])
            ->assertStatus(200)
            ->assertJsonPath('data.notes', 'Call after onboarding.')
            ->assertJsonPath('data.field_notes', $fieldNotes);
        // A map: MySQL's JSON type re-sorts its keys.
        $this->assertEquals(['Call after onboarding.', $fieldNotes], [$endpoint->fresh()->notes, $endpoint->fresh()->field_notes]);

        // An empty note and an empty set of field notes are stored as none.
        $this->actingAs($this->owner)
            ->putJson("/api/endpoints/{$endpoint->id}", ['notes' => '', 'field_notes' => []])
            ->assertStatus(200)
            ->assertJsonPath('data.notes', null)
            ->assertJsonPath('data.field_notes', null);
        $this->assertSame([null, null], [$endpoint->fresh()->notes, $endpoint->fresh()->field_notes]);
    }

    public function test_update_leaves_the_notes_untouched_when_omitted(): void
    {
        $endpoint = Endpoint::factory()->create([
            'project_id' => $this->project->id,
            'notes' => 'Ours',
            'field_notes' => ['body:name' => 'Legal name'],
        ]);

        $this->actingAs($this->owner)
            ->putJson("/api/endpoints/{$endpoint->id}", ['description' => 'Reworded'])
            ->assertStatus(200)
            ->assertJsonPath('data.notes', 'Ours')
            ->assertJsonPath('data.field_notes', ['body:name' => 'Legal name']);
    }

    public function test_store_and_show_carry_the_notes(): void
    {
        $response = $this->actingAs($this->owner)
            ->postJson("/api/projects/{$this->project->id}/endpoints", [
                'method' => 'GET',
                'path' => '/api/users',
                'auth_type' => 'inherit',
                'notes' => 'Paginated.',
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.notes', 'Paginated.')
            ->assertJsonPath('data.field_notes', null);

        $this->actingAs($this->owner)
            ->getJson('/api/endpoints/'.$response->json('data.id'))
            ->assertStatus(200)
            ->assertJsonPath('data.notes', 'Paginated.');
    }

    public function test_a_duplicate_keeps_the_notes(): void
    {
        $endpoint = Endpoint::factory()->create([
            'project_id' => $this->project->id,
            'notes' => 'Ours',
            'field_notes' => ['query:page' => 'From 1'],
        ]);

        $this->actingAs($this->owner)
            ->postJson("/api/endpoints/{$endpoint->id}/duplicate")
            ->assertStatus(201)
            ->assertJsonPath('data.notes', 'Ours')
            ->assertJsonPath('data.field_notes', ['query:page' => 'From 1']);
    }

    // -------------------------------------------------------------------------
    // 401 / 404
    // -------------------------------------------------------------------------

    public function test_update_of_the_notes_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);

        $this->putJson("/api/endpoints/{$endpoint->id}", ['notes' => 'Ours'])->assertStatus(401);
        $this->assertNull($endpoint->fresh()->notes);
    }

    public function test_update_of_the_notes_returns_404_for_another_users_endpoint(): void
    {
        $other = User::factory()->create();
        $endpoint = Endpoint::factory()->create(['project_id' => $this->createOwnedProject($other)->id]);

        $this->actingAs($this->owner)
            ->putJson("/api/endpoints/{$endpoint->id}", ['notes' => 'Ours'])
            ->assertStatus(404);
        $this->assertNull($endpoint->fresh()->notes);
    }

    // -------------------------------------------------------------------------
    // 422
    // -------------------------------------------------------------------------

    public function test_field_notes_must_be_keyed_by_body_query_or_header(): void
    {
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);

        foreach ([['name' => 'x'], ['body:' => 'x'], ['Legal name'], 'Legal name'] as $fieldNotes) {
            $this->actingAs($this->owner)
                ->putJson("/api/endpoints/{$endpoint->id}", ['field_notes' => $fieldNotes])
                ->assertStatus(422)
                ->assertJsonValidationErrors(['field_notes']);
        }
        $this->assertNull($endpoint->fresh()->field_notes);
    }

    public function test_a_note_must_be_text_of_limited_length(): void
    {
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);

        $this->actingAs($this->owner)
            ->putJson("/api/endpoints/{$endpoint->id}", ['notes' => str_repeat('a', 10001)])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['notes']);
        $this->actingAs($this->owner)
            ->putJson("/api/endpoints/{$endpoint->id}", ['field_notes' => ['body:name' => ['nested']]])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['field_notes.body:name']);
    }
}
