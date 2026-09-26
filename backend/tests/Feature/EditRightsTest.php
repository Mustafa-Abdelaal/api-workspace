<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * ADR 025: a per-member edit override wins over the role default in every
 * edit-gated service (one representative write per domain), and the project's
 * own update splits Name/Description (owner) from Base URL/Default Auth (edit right).
 */
class EditRightsTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, array{string, array<string, mixed>, string}> */
    public static function gatedWrites(): array
    {
        return [
            'endpoints' => ['endpoints', ['method' => 'GET', 'path' => '/api/users', 'auth_type' => 'none'], 'endpoints'],
            'folders' => ['folders', ['name' => 'Authentication', 'order' => 0], 'folders'],
            'contracts' => ['resources', ['name' => 'UserResource'], 'resources'],
            'environments' => ['environments', ['name' => 'Staging'], 'environments'],
            'project variables' => ['variables', ['key' => 'default_timeout', 'value' => '30'], 'project_variables'],
            'default headers' => ['default-headers', ['key' => 'X-Api-Version', 'value' => '2', 'order' => 0], 'project_default_headers'],
        ];
    }

    /** @param array<string, mixed> $payload */
    #[DataProvider('gatedWrites')]
    public function test_qa_member_granted_edit_can_write(string $route, array $payload, string $table): void
    {
        [$project, $qa] = $this->projectWithMember('qa', true);

        $this->actingAs($qa)
            ->postJson("/api/projects/{$project->id}/{$route}", $payload)
            ->assertStatus(201);

        $this->assertDatabaseHas($table, ['project_id' => $project->id]);
    }

    /** @param array<string, mixed> $payload */
    #[DataProvider('gatedWrites')]
    public function test_backend_member_with_edit_revoked_gets_404(string $route, array $payload, string $table): void
    {
        [$project, $backend] = $this->projectWithMember('backend', false);
        $before = $project->{$this->relationFor($table)}()->count();

        $this->actingAs($backend)
            ->postJson("/api/projects/{$project->id}/{$route}", $payload)
            ->assertStatus(404);

        $this->assertSame($before, $project->{$this->relationFor($table)}()->count());
    }

    /** @param array<string, mixed> $payload */
    #[DataProvider('gatedWrites')]
    public function test_qa_member_without_override_still_gets_404(string $route, array $payload, string $table): void
    {
        [$project, $qa] = $this->projectWithMember('qa', null);

        $this->actingAs($qa)
            ->postJson("/api/projects/{$project->id}/{$route}", $payload)
            ->assertStatus(404);
    }

    public function test_project_resource_reports_viewers_effective_edit_right(): void
    {
        [$project, $qa] = $this->projectWithMember('qa', true);

        $this->actingAs($qa)
            ->getJson("/api/projects/{$project->id}")
            ->assertOk()
            ->assertJsonPath('data.my_role', 'qa')
            ->assertJsonPath('data.my_can_edit', true);

        $this->actingAs($project->createdBy)
            ->getJson("/api/projects/{$project->id}")
            ->assertJsonPath('data.my_can_edit', true);
    }

    // -------------------------------------------------------------------------
    // PATCH /api/projects/{project} — the closed update gap
    // -------------------------------------------------------------------------

    public function test_editor_can_update_base_url_and_default_auth(): void
    {
        [$project, $qa] = $this->projectWithMember('qa', true);

        $this->actingAs($qa)
            ->patchJson("/api/projects/{$project->id}", [
                'base_url' => 'https://api.example.test',
                'default_auth_type' => 'bearer',
                'default_auth_config' => ['token' => '{{token}}'],
            ])
            ->assertOk()
            ->assertJsonPath('data.base_url', 'https://api.example.test')
            ->assertJsonPath('data.default_auth_type', 'bearer');

        $this->assertDatabaseHas('projects', ['id' => $project->id, 'base_url' => 'https://api.example.test']);
    }

    public function test_member_without_edit_cannot_update_base_url_or_default_auth(): void
    {
        [$project, $backend] = $this->projectWithMember('backend', false);

        $this->actingAs($backend)
            ->patchJson("/api/projects/{$project->id}", ['base_url' => 'https://evil.example.test'])
            ->assertStatus(404);

        $this->actingAs($backend)
            ->patchJson("/api/projects/{$project->id}", ['default_auth_type' => 'basic'])
            ->assertStatus(404);

        $this->assertDatabaseMissing('projects', ['id' => $project->id, 'base_url' => 'https://evil.example.test']);
        $this->assertDatabaseMissing('projects', ['id' => $project->id, 'default_auth_type' => 'basic']);
    }

    public function test_non_owner_editor_cannot_rename_or_redescribe_project(): void
    {
        [$project, $backend] = $this->projectWithMember('backend', null);
        $originalName = $project->name;

        $this->actingAs($backend)
            ->patchJson("/api/projects/{$project->id}", ['name' => 'Renamed'])
            ->assertStatus(404);

        $this->actingAs($backend)
            ->patchJson("/api/projects/{$project->id}", ['description' => 'Changed'])
            ->assertStatus(404);

        $this->assertDatabaseHas('projects', ['id' => $project->id, 'name' => $originalName]);
    }

    public function test_owner_can_update_every_project_field(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $this->actingAs($owner)
            ->patchJson("/api/projects/{$project->id}", [
                'name' => 'Renamed',
                'description' => 'Changed',
                'base_url' => 'https://api.example.test',
                'default_auth_type' => 'none',
            ])
            ->assertOk()
            ->assertJsonPath('data.name', 'Renamed');
    }

    /** @return array{Project, User} */
    private function projectWithMember(string $role, ?bool $editOverride): array
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $member = User::factory()->create();
        ProjectMember::factory()->{$role}()->create([
            'project_id' => $project->id,
            'user_id' => $member->id,
            'edit_override' => $editOverride,
        ]);

        return [$project, $member];
    }

    private function relationFor(string $table): string
    {
        return match ($table) {
            'project_variables' => 'variables',
            'project_default_headers' => 'defaultHeaders',
            default => $table,
        };
    }
}
