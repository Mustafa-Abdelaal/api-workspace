<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

// ADR 034: an endpoint's post-request extraction rules are saved with it.
class EndpointChainRulesTest extends TestCase
{
    use RefreshDatabase;

    private const RULES = [
        ['json_path' => '$.data.token', 'variable_key' => 'token', 'scope' => 'env'],
        ['json_path' => 'data.user.id', 'variable_key' => 'user_id', 'scope' => 'global'],
    ];

    public function test_a_new_endpoint_has_no_saved_rules(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", ['method' => 'POST', 'path' => '/api/login', 'auth_type' => 'none'])
            ->assertStatus(201)
            ->assertJsonPath('data.chain_rules', null);
    }

    public function test_update_saves_the_rules_and_show_returns_them(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['chain_rules' => self::RULES])
            ->assertStatus(200)
            ->assertJsonPath('data.chain_rules', self::RULES);

        $this->actingAs($user)
            ->getJson("/api/endpoints/{$endpoint->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.chain_rules', self::RULES);

        // An update that doesn't mention them leaves them alone; an empty list clears them.
        $this->actingAs($user)->putJson("/api/endpoints/{$endpoint->id}", ['name' => 'Login'])
            ->assertStatus(200)->assertJsonPath('data.chain_rules', self::RULES);
        $this->actingAs($user)->putJson("/api/endpoints/{$endpoint->id}", ['chain_rules' => []])
            ->assertStatus(200)->assertJsonPath('data.chain_rules', []);
    }

    public function test_a_duplicate_copies_the_rules(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'chain_rules' => self::RULES]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/duplicate")
            ->assertStatus(201)
            ->assertJsonPath('data.chain_rules', self::RULES);
    }

    public function test_update_rejects_malformed_rules(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['chain_rules' => 'token'])
            ->assertStatus(422)->assertJsonValidationErrors(['chain_rules']);
        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['chain_rules' => [['json_path' => '$.token', 'variable_key' => 'token', 'scope' => 'session']]])
            ->assertStatus(422)->assertJsonValidationErrors(['chain_rules.0.scope']);
        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['chain_rules' => [['json_path' => '$.token', 'scope' => 'env']]])
            ->assertStatus(422)->assertJsonValidationErrors(['chain_rules.0.variable_key']);
        // An object keyed by name is not a list; the client maps the saved rules as an array.
        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['chain_rules' => ['a' => ['json_path' => '$.token', 'variable_key' => 'token', 'scope' => 'env']]])
            ->assertStatus(422)->assertJsonValidationErrors(['chain_rules']);
        $this->assertNull($endpoint->fresh()->chain_rules);
    }

    public function test_update_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['chain_rules' => self::RULES])
            ->assertStatus(404);
        $this->assertNull($endpoint->fresh()->chain_rules);
    }

    public function test_a_member_without_edit_rights_cannot_save_rules(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($qa)
            ->putJson("/api/endpoints/{$endpoint->id}", ['chain_rules' => self::RULES])
            ->assertStatus(404);
        $this->assertNull($endpoint->fresh()->chain_rules);
    }

    public function test_update_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->putJson("/api/endpoints/{$endpoint->id}", ['chain_rules' => self::RULES])
            ->assertStatus(401);
    }
}
