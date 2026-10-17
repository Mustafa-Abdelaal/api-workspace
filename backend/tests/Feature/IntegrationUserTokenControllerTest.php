<?php

namespace Tests\Feature;

use App\Models\IntegrationUserToken;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

// Personal sync codes (ADR 037 §2): members who may edit the project generate, rotate and revoke
// their own; the owner lists every member's code (never the secret) and may revoke any.
class IntegrationUserTokenControllerTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Project $project;

    private ProjectIntegration $integration;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = User::factory()->create();
        $this->project = $this->createOwnedProject($this->owner);
        $this->integration = ProjectIntegration::factory()->create([
            'project_id' => $this->project->id,
            'key' => 'rx',
            'created_by' => $this->owner->id,
        ]);
    }

    private function addMember(string $state = 'backend', ?Project $project = null): User
    {
        $user = User::factory()->create();
        ProjectMember::factory()->{$state}()->create([
            'project_id' => ($project ?? $this->project)->id,
            'user_id' => $user->id,
        ]);

        return $user;
    }

    private function codeFor(User $user, ?ProjectIntegration $integration = null): IntegrationUserToken
    {
        return IntegrationUserToken::factory()->create([
            'project_integration_id' => ($integration ?? $this->integration)->id,
            'user_id' => $user->id,
        ]);
    }

    // -------------------------------------------------------------------------
    // GET /api/integrations/{integration}/user-tokens
    // -------------------------------------------------------------------------

    public function test_index_shows_the_owner_every_members_code_without_the_secret(): void
    {
        $backend = $this->addMember();
        $this->codeFor($this->owner);
        $this->codeFor($backend);

        $this->actingAs($this->owner)->getJson("/api/integrations/{$this->integration->id}/user-tokens")
            ->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.1.user.id', $backend->id)
            ->assertJsonPath('data.1.user.email', $backend->email)
            ->assertJsonPath('data.1.token_last_four', 'test')
            ->assertJsonPath('data.1.last_used_at', null)
            ->assertJsonMissingPath('data.0.token')
            ->assertJsonMissingPath('data.0.token_hash');
    }

    public function test_index_shows_any_other_member_only_their_own_code(): void
    {
        $backend = $this->addMember();
        $qa = $this->addMember('qa');
        $this->codeFor($this->owner);
        $own = $this->codeFor($backend);

        $this->actingAs($backend)->getJson("/api/integrations/{$this->integration->id}/user-tokens")
            ->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $own->id);

        $this->actingAs($qa)->getJson("/api/integrations/{$this->integration->id}/user-tokens")
            ->assertStatus(200)
            ->assertJsonCount(0, 'data');
    }

    public function test_index_requires_authentication(): void
    {
        $this->getJson("/api/integrations/{$this->integration->id}/user-tokens")->assertStatus(401);
    }

    public function test_index_returns_404_for_a_non_member(): void
    {
        $this->actingAs(User::factory()->create())
            ->getJson("/api/integrations/{$this->integration->id}/user-tokens")
            ->assertStatus(404);
    }

    // -------------------------------------------------------------------------
    // POST /api/integrations/{integration}/user-tokens
    // -------------------------------------------------------------------------

    public function test_store_generates_the_callers_code_and_shows_it_once(): void
    {
        $backend = $this->addMember();

        $response = $this->actingAs($backend)->postJson("/api/integrations/{$this->integration->id}/user-tokens");

        $response->assertStatus(201)
            ->assertJsonPath('data.user.id', $backend->id)
            ->assertJsonPath('data.project_integration_id', $this->integration->id);
        $token = $response->json('data.token');
        $this->assertMatchesRegularExpression('/^pbu_[A-Za-z0-9]{40}$/', $token);
        $this->assertSame(substr($token, -4), $response->json('data.token_last_four'));
        $this->assertDatabaseHas('integration_user_tokens', [
            'project_integration_id' => $this->integration->id,
            'user_id' => $backend->id,
            'token_hash' => hash('sha256', $token),
        ]);

        $this->actingAs($backend)->getJson("/api/integrations/{$this->integration->id}/user-tokens")
            ->assertJsonMissingPath('data.0.token');
    }

    public function test_store_lets_the_owner_generate_their_own_code(): void
    {
        $this->actingAs($this->owner)->postJson("/api/integrations/{$this->integration->id}/user-tokens")
            ->assertStatus(201)
            ->assertJsonPath('data.user.id', $this->owner->id);
    }

    public function test_store_requires_authentication(): void
    {
        $this->postJson("/api/integrations/{$this->integration->id}/user-tokens")->assertStatus(401);
        $this->assertDatabaseCount('integration_user_tokens', 0);
    }

    public function test_store_returns_404_for_a_member_who_may_not_edit(): void
    {
        $qa = $this->addMember('qa');

        $this->actingAs($qa)->postJson("/api/integrations/{$this->integration->id}/user-tokens")->assertStatus(404);
        $this->assertDatabaseCount('integration_user_tokens', 0);
    }

    public function test_store_returns_404_for_another_projects_integration(): void
    {
        $outsider = User::factory()->create();
        $this->createOwnedProject($outsider);

        $this->actingAs($outsider)->postJson("/api/integrations/{$this->integration->id}/user-tokens")->assertStatus(404);
        $this->assertDatabaseCount('integration_user_tokens', 0);
    }

    public function test_store_rejects_a_second_code_for_the_same_member(): void
    {
        $backend = $this->addMember();
        $existing = $this->codeFor($backend);

        $this->actingAs($backend)->postJson("/api/integrations/{$this->integration->id}/user-tokens")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['code']);
        $this->assertSame([$existing->id], IntegrationUserToken::pluck('id')->all());
    }

    // -------------------------------------------------------------------------
    // POST /api/user-tokens/{userToken}/rotate
    // -------------------------------------------------------------------------

    public function test_rotate_replaces_the_callers_code_and_shows_the_new_one_once(): void
    {
        $backend = $this->addMember();
        $code = $this->codeFor($backend);
        $oldHash = $code->token_hash;

        $response = $this->actingAs($backend)->postJson("/api/user-tokens/{$code->id}/rotate");

        $response->assertStatus(200)->assertJsonPath('data.id', $code->id);
        $token = $response->json('data.token');
        $this->assertStringStartsWith('pbu_', $token);
        $fresh = $code->fresh();
        $this->assertNotSame($oldHash, $fresh->token_hash);
        $this->assertSame(hash('sha256', $token), $fresh->token_hash);
    }

    public function test_rotate_requires_authentication(): void
    {
        $code = $this->codeFor($this->addMember());

        $this->postJson("/api/user-tokens/{$code->id}/rotate")->assertStatus(401);
    }

    public function test_rotate_returns_404_for_someone_elses_code_even_the_owner(): void
    {
        $code = $this->codeFor($this->addMember());
        $hash = $code->token_hash;

        $this->actingAs($this->owner)->postJson("/api/user-tokens/{$code->id}/rotate")->assertStatus(404);
        $this->actingAs(User::factory()->create())->postJson("/api/user-tokens/{$code->id}/rotate")->assertStatus(404);
        $this->assertSame($hash, $code->fresh()->token_hash);
    }

    public function test_rotate_returns_404_once_the_member_may_no_longer_edit(): void
    {
        $member = $this->addMember();
        $code = $this->codeFor($member);
        ProjectMember::where('user_id', $member->id)->update(['role' => 'qa']);

        $this->actingAs($member)->postJson("/api/user-tokens/{$code->id}/rotate")->assertStatus(404);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/user-tokens/{userToken}
    // -------------------------------------------------------------------------

    public function test_destroy_revokes_the_callers_own_code(): void
    {
        $backend = $this->addMember();
        $code = $this->codeFor($backend);

        $this->actingAs($backend)->deleteJson("/api/user-tokens/{$code->id}")->assertStatus(204);
        $this->assertDatabaseMissing('integration_user_tokens', ['id' => $code->id]);
    }

    public function test_destroy_lets_the_owner_revoke_any_members_code(): void
    {
        $code = $this->codeFor($this->addMember());

        $this->actingAs($this->owner)->deleteJson("/api/user-tokens/{$code->id}")->assertStatus(204);
        $this->assertDatabaseMissing('integration_user_tokens', ['id' => $code->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $code = $this->codeFor($this->addMember());

        $this->deleteJson("/api/user-tokens/{$code->id}")->assertStatus(401);
        $this->assertDatabaseHas('integration_user_tokens', ['id' => $code->id]);
    }

    public function test_destroy_returns_404_for_another_members_code_and_across_projects(): void
    {
        $code = $this->codeFor($this->addMember());
        $otherOwner = User::factory()->create();
        $otherProject = $this->createOwnedProject($otherOwner);
        $this->addMember('backend', $otherProject);

        $this->actingAs($this->addMember())->deleteJson("/api/user-tokens/{$code->id}")->assertStatus(404);
        $this->actingAs($otherOwner)->deleteJson("/api/user-tokens/{$code->id}")->assertStatus(404);
        $this->assertDatabaseHas('integration_user_tokens', ['id' => $code->id]);
    }

    // -------------------------------------------------------------------------
    // Revoked with the membership, the integration and the account
    // -------------------------------------------------------------------------

    public function test_removing_a_member_revokes_their_code_in_that_project_only(): void
    {
        $member = $this->addMember();
        $code = $this->codeFor($member);
        $otherOwner = User::factory()->create();
        $otherProject = $this->createOwnedProject($otherOwner);
        ProjectMember::factory()->backend()->create(['project_id' => $otherProject->id, 'user_id' => $member->id]);
        $otherIntegration = ProjectIntegration::factory()->create(['project_id' => $otherProject->id, 'created_by' => $otherOwner->id]);
        $otherCode = $this->codeFor($member, $otherIntegration);
        $membership = ProjectMember::where('project_id', $this->project->id)->where('user_id', $member->id)->firstOrFail();

        $this->actingAs($this->owner)->deleteJson("/api/members/{$membership->id}")->assertStatus(204);

        $this->assertDatabaseMissing('integration_user_tokens', ['id' => $code->id]);
        $this->assertDatabaseHas('integration_user_tokens', ['id' => $otherCode->id]);
    }

    public function test_deleting_the_integration_revokes_every_code(): void
    {
        $this->codeFor($this->addMember());

        $this->actingAs($this->owner)->deleteJson("/api/integrations/{$this->integration->id}")->assertStatus(204);
        $this->assertDatabaseCount('integration_user_tokens', 0);
    }
}
