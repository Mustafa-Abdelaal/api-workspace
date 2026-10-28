<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Project;
use App\Models\RequestHistoryEntry;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RequestHistoryEntryControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/endpoints/{endpoint}/history
    // -------------------------------------------------------------------------

    public function test_index_returns_history_for_owned_endpoint(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        RequestHistoryEntry::factory()->count(3)->create(['endpoint_id' => $endpoint->id]);

        $other = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $other->id]);
        $otherEndpoint = Endpoint::factory()->create(['project_id' => $otherProject->id]);
        RequestHistoryEntry::factory()->count(2)->create(['endpoint_id' => $otherEndpoint->id]);

        $response = $this->actingAs($user)->getJson("/api/endpoints/{$endpoint->id}/history");

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data')
            ->assertJsonStructure([
                'data' => [[
                    'id', 'endpoint_id', 'kind', 'method', 'url',
                    'request_headers', 'request_body',
                    'response_status_code', 'response_headers', 'response_body',
                    'duration_ms', 'auth_login_name', 'sent_by', 'sent_by_name', 'created_at',
                ]],
            ]);
    }

    public function test_index_returns_newest_first(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $older = RequestHistoryEntry::factory()->create(['endpoint_id' => $endpoint->id, 'url' => 'https://api.test/older', 'created_at' => now()->subMinute()]);
        $newer = RequestHistoryEntry::factory()->create(['endpoint_id' => $endpoint->id, 'url' => 'https://api.test/newer', 'created_at' => now()]);

        $response = $this->actingAs($user)->getJson("/api/endpoints/{$endpoint->id}/history");

        $response->assertStatus(200);
        $urls = collect($response->json('data'))->pluck('url')->all();
        $this->assertSame([$newer->url, $older->url], $urls);
    }

    public function test_index_breaks_same_second_ties_by_newest_id(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $at = now()->startOfSecond();
        $token = RequestHistoryEntry::factory()->create(['endpoint_id' => $endpoint->id, 'kind' => 'oauth2_token', 'created_at' => $at]);
        $request = RequestHistoryEntry::factory()->create(['endpoint_id' => $endpoint->id, 'created_at' => $at]);

        $response = $this->actingAs($user)->getJson("/api/endpoints/{$endpoint->id}/history");

        $response->assertStatus(200);
        $this->assertSame([$request->id, $token->id], collect($response->json('data'))->pluck('id')->all());
        $this->assertSame(['request', 'oauth2_token'], collect($response->json('data'))->pluck('kind')->all());
    }

    public function test_index_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/endpoints/{$endpoint->id}/history")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->getJson("/api/endpoints/{$endpoint->id}/history")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/endpoints/{endpoint}/history
    // -------------------------------------------------------------------------

    public function test_store_creates_entry_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $payload = [
            'method' => 'POST',
            'url' => 'https://api.test/tasks',
            'request_headers' => ['Content-Type' => 'application/json'],
            'request_body' => '{"title":"test"}',
            'response_status_code' => 201,
            'response_headers' => ['Content-Type' => 'application/json'],
            'response_body' => '{"id":"01H..."}',
            'duration_ms' => 123,
        ];

        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/history", $payload);

        $response->assertStatus(201)
            ->assertJsonPath('data.method', 'POST')
            ->assertJsonPath('data.url', 'https://api.test/tasks')
            ->assertJsonPath('data.response_status_code', 201)
            ->assertJsonPath('data.duration_ms', 123);

        $this->assertDatabaseHas('request_history_entries', [
            'endpoint_id' => $endpoint->id,
            'method' => 'POST',
            'response_status_code' => 201,
        ]);
    }

    public function test_store_records_the_login_name_and_old_rows_have_none(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $old = RequestHistoryEntry::factory()->create(['endpoint_id' => $endpoint->id, 'created_at' => now()->subMinute()]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/history", [
            'method' => 'GET',
            'url' => 'https://api.test/x',
            'response_status_code' => 200,
            'duration_ms' => 10,
            'auth_login_name' => 'Seller',
        ])->assertStatus(201)->assertJsonPath('data.auth_login_name', 'Seller');

        $this->assertDatabaseHas('request_history_entries', ['endpoint_id' => $endpoint->id, 'auth_login_name' => 'Seller']);

        $rows = $this->actingAs($user)->getJson("/api/endpoints/{$endpoint->id}/history")->assertStatus(200)->json('data');
        $this->assertSame(['Seller', null], array_column($rows, 'auth_login_name'));
        $this->assertSame($old->id, $rows[1]['id']);
    }

    public function test_store_records_the_sender_and_ignores_a_sent_by_in_the_body(): void
    {
        $user = User::factory()->create(['name' => 'Nora Newdev']);
        $other = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/history", [
            'method' => 'GET',
            'url' => 'https://api.test/x',
            'response_status_code' => 200,
            'duration_ms' => 10,
            'sent_by' => $other->id,
        ])->assertStatus(201)
            ->assertJsonPath('data.sent_by', $user->id)
            ->assertJsonPath('data.sent_by_name', 'Nora Newdev');

        $this->assertDatabaseHas('request_history_entries', ['endpoint_id' => $endpoint->id, 'sent_by' => $user->id]);
    }

    public function test_index_names_each_sender_and_old_or_removed_senders_have_none(): void
    {
        $user = User::factory()->create(['name' => 'Nora Newdev']);
        $mate = User::factory()->create(['name' => 'Sam Mate']);
        $gone = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        RequestHistoryEntry::factory()->create(['endpoint_id' => $endpoint->id, 'sent_by' => $mate->id, 'created_at' => now()]);
        RequestHistoryEntry::factory()->create(['endpoint_id' => $endpoint->id, 'sent_by' => $gone->id, 'created_at' => now()->subMinute()]);
        RequestHistoryEntry::factory()->create(['endpoint_id' => $endpoint->id, 'created_at' => now()->subMinutes(2)]);
        $gone->delete();

        $rows = $this->actingAs($user)->getJson("/api/endpoints/{$endpoint->id}/history")->assertStatus(200)->json('data');

        $this->assertSame([$mate->id, null, null], array_column($rows, 'sent_by'));
        $this->assertSame(['Sam Mate', null, null], array_column($rows, 'sent_by_name'));
    }

    public function test_store_rejects_an_oversized_login_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/history", [
            'method' => 'GET',
            'url' => 'https://api.test/x',
            'response_status_code' => 200,
            'duration_ms' => 10,
            'auth_login_name' => str_repeat('a', 256),
        ])->assertStatus(422)->assertJsonValidationErrors(['auth_login_name']);
    }

    public function test_store_defaults_kind_to_request(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/history", [
            'method' => 'GET',
            'url' => 'https://api.test/x',
            'response_status_code' => 200,
            'duration_ms' => 10,
        ])
            ->assertStatus(201)
            ->assertJsonPath('data.kind', 'request');

        $this->assertDatabaseHas('request_history_entries', ['endpoint_id' => $endpoint->id, 'kind' => 'request']);
    }

    public function test_store_records_an_oauth2_token_entry(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/history", [
            'kind' => 'oauth2_token',
            'method' => 'POST',
            'url' => 'https://auth.test/oauth/token',
            'request_body' => 'grant_type=client_credentials&client_secret=%E2%80%A2%E2%80%A2%E2%80%A2',
            'response_status_code' => 200,
            'response_body' => '{"access_token":"•••","token_type":"Bearer"}',
            'duration_ms' => 42,
        ])
            ->assertStatus(201)
            ->assertJsonPath('data.kind', 'oauth2_token')
            ->assertJsonPath('data.url', 'https://auth.test/oauth/token');

        $this->assertDatabaseHas('request_history_entries', ['endpoint_id' => $endpoint->id, 'kind' => 'oauth2_token']);
    }

    public function test_store_rejects_an_unknown_kind(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/history", [
            'kind' => 'login',
            'method' => 'GET',
            'url' => 'https://api.test/x',
            'response_status_code' => 200,
            'duration_ms' => 10,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['kind']);

        $this->assertDatabaseCount('request_history_entries', 0);
    }

    public function test_store_accepts_zero_status_for_network_error_sentinel(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $payload = [
            'method' => 'GET',
            'url' => 'https://unreachable.test/x',
            'response_status_code' => 0,
            'duration_ms' => 5,
        ];

        $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/history", $payload)
            ->assertStatus(201)
            ->assertJsonPath('data.response_status_code', 0);
    }

    public function test_store_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/history", [
                'method' => 'GET',
                'url' => 'https://api.test/x',
                'response_status_code' => 200,
                'duration_ms' => 10,
            ])
            ->assertStatus(404);
    }

    public function test_store_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->postJson("/api/endpoints/{$endpoint->id}/history", [])->assertStatus(401);
    }

    public function test_store_validates_required_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/history", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['method', 'url', 'response_status_code', 'duration_ms']);
    }

    public function test_store_prunes_oldest_entry_beyond_per_endpoint_cap(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $oldest = null;
        for ($i = 0; $i < 50; $i++) {
            $entry = RequestHistoryEntry::factory()->create([
                'endpoint_id' => $endpoint->id,
                'created_at' => now()->subMinutes(50 - $i),
            ]);
            if ($i === 0) {
                $oldest = $entry;
            }
        }

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/history", [
            'method' => 'GET',
            'url' => 'https://api.test/newest',
            'response_status_code' => 200,
            'duration_ms' => 10,
        ])->assertStatus(201);

        $this->assertDatabaseCount('request_history_entries', 50);
        $this->assertDatabaseMissing('request_history_entries', ['id' => $oldest->id]);
    }

    public function test_store_pruning_does_not_touch_a_different_endpoints_entries(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $otherEndpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        RequestHistoryEntry::factory()->count(10)->create(['endpoint_id' => $otherEndpoint->id]);

        for ($i = 0; $i < 50; $i++) {
            RequestHistoryEntry::factory()->create([
                'endpoint_id' => $endpoint->id,
                'created_at' => now()->subMinutes(50 - $i),
            ]);
        }

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/history", [
            'method' => 'GET',
            'url' => 'https://api.test/newest',
            'response_status_code' => 200,
            'duration_ms' => 10,
        ])->assertStatus(201);

        $this->assertDatabaseCount('request_history_entries', 60);
        $this->assertSame(10, RequestHistoryEntry::query()->where('endpoint_id', $otherEndpoint->id)->count());
    }

    // -------------------------------------------------------------------------
    // DELETE /api/endpoints/{endpoint}/history
    // -------------------------------------------------------------------------

    public function test_clear_deletes_all_entries_for_endpoint(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        RequestHistoryEntry::factory()->count(3)->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->deleteJson("/api/endpoints/{$endpoint->id}/history")
            ->assertStatus(204);

        $this->assertDatabaseCount('request_history_entries', 0);
    }

    public function test_clear_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        RequestHistoryEntry::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->deleteJson("/api/endpoints/{$endpoint->id}/history")
            ->assertStatus(404);

        $this->assertDatabaseCount('request_history_entries', 1);
    }

    public function test_clear_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->deleteJson("/api/endpoints/{$endpoint->id}/history")->assertStatus(401);
    }
}
