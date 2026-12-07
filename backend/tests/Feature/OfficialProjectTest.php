<?php

namespace Tests\Feature;

use App\Enums\AuthType;
use App\Enums\ProjectRole;
use App\Models\AuthLogin;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\User;
use App\Services\OfficialProjectService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

// The official "Postboy API" project (POSTBOY-API-PROJECT): created once by `postboy:official-project`,
// every account a view-only member (admins edit), new accounts added as they are created. Membership is
// the existing kind, so the 404 hide-existence pattern for a project's non-members is unchanged.
class OfficialProjectTest extends TestCase
{
    use RefreshDatabase;

    private function createOfficialProject(User $admin): Project
    {
        $this->artisan('postboy:official-project', ['--owner' => $admin->email])->assertSuccessful();

        return ProjectIntegration::query()->where('key', 'postboy')->firstOrFail()->project;
    }

    public function test_command_creates_the_project_and_integration_once_and_prints_the_code_once(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);

        $this->artisan('postboy:official-project')
            ->expectsOutputToContain('Created the "Postboy API" project')
            ->expectsOutputToContain('pbi_')
            ->assertSuccessful();

        $this->artisan('postboy:official-project')
            ->expectsOutputToContain('already exists')
            ->doesntExpectOutputToContain('pbi_')
            ->assertSuccessful();

        $this->assertSame(1, Project::query()->where('name', 'Postboy API')->count());
        $integration = ProjectIntegration::query()->where('key', 'postboy')->sole();
        $this->assertSame($admin->id, $integration->project->created_by);
        $this->assertSame(ProjectRole::Owner, $integration->project->members()->where('user_id', $admin->id)->sole()->role);
    }

    public function test_setup_sets_a_login_based_default_auth_and_the_personal_variables_once(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $project = $this->createOfficialProject($admin);

        $login = $project->authAreas()->where('is_default', true)->sole()->logins()->sole();
        $this->assertSame(AuthType::Bearer, $login->auth_type);
        $this->assertSame(['token' => '{{'.$login->token_variable_key.'}}'], $login->auth_config);
        $this->assertSame('{{email}}', $login->username);
        $this->assertSame('{{password}}', $login->password);
        $this->assertSame('email', $login->username_field);
        $this->assertSame('token', $login->token_path);
        $this->assertNull($login->login_endpoint_id);
        $this->assertSame([['key' => 'device_name', 'value' => 'postboy-api-project']], $login->extra_fields);

        $variables = $project->variables()->orderBy('key')->get(['key', 'value', 'is_secret'])
            ->map(fn ($v) => [$v->key, $v->value, (bool) $v->is_secret])->all();
        $this->assertSame([['email', '', false], ['integrationKey', '', false], ['password', '', true], ['syncCode', '', true]], $variables);

        // The first push syncs POST /auth/login; the admin's next run of the command links it and changes nothing else.
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'method' => 'POST', 'path' => '/auth/login']);
        $sync = Endpoint::factory()->create(['project_id' => $project->id, 'method' => 'PUT', 'path' => '/integrations/:key/sync', 'auth_type' => 'none', 'auth_config' => null]);
        $login->update(['token_path' => 'data.token']);
        $project->variables()->where('key', 'syncCode')->update(['value' => 'pbm_kept']);

        $this->createOfficialProject($admin);
        $this->createOfficialProject($admin);

        $login->refresh();
        $this->assertSame($endpoint->id, $login->login_endpoint_id);
        $this->assertSame('data.token', $login->token_path);
        $this->assertSame(1, AuthLogin::query()->count());
        $this->assertSame(4, $project->variables()->count());
        $this->assertSame('pbm_kept', $project->variables()->where('key', 'syncCode')->value('value'));

        $sync->refresh();
        $this->assertSame(AuthType::Bearer, $sync->auth_type);
        $this->assertSame(['token' => '{{syncCode}}'], $sync->auth_config);
        // Auth someone set on the sync endpoint is theirs: a later run leaves it.
        $sync->update(['auth_config' => ['token' => '{{mySyncCode}}']]);
        $this->createOfficialProject($admin);
        $this->assertSame(['token' => '{{mySyncCode}}'], $sync->refresh()->auth_config);
    }

    public function test_the_body_the_default_login_sends_logs_in(): void
    {
        $admin = User::factory()->create(['is_admin' => true, 'email' => 'maya@example.com', 'password' => bcrypt('secret123')]);
        $project = $this->createOfficialProject($admin);
        $login = $project->authAreas()->where('is_default', true)->sole()->logins()->sole();

        // The same body the login step builds (useRefreshAuthToken): the extra body fields, then the
        // username and password fields, with `{{email}}` / `{{password}}` resolved to this member's own values.
        $body = [
            ...collect($login->extra_fields)->pluck('value', 'key')->all(),
            $login->username_field => str_replace('{{email}}', 'maya@example.com', (string) $login->username),
            $login->password_field => str_replace('{{password}}', 'secret123', (string) $login->password),
        ];

        $response = $this->postJson('/api/auth/login', $body)->assertOk();
        $this->assertNotEmpty(data_get($response->json(), (string) $login->token_path));
        $this->assertSame('postboy-api-project', $admin->tokens()->sole()->name);
    }

    public function test_a_rerun_keeps_the_extra_fields_someone_changed(): void
    {
        // Guards existing behaviour (setup never overwrites a changed list); it also passes without the device_name fill.
        $admin = User::factory()->create(['is_admin' => true]);
        $project = $this->createOfficialProject($admin);
        $login = $project->authAreas()->where('is_default', true)->sole()->logins()->sole();
        $login->update(['extra_fields' => [['key' => 'device_name', 'value' => 'my-laptop']]]);

        $this->createOfficialProject($admin);

        $this->assertSame([['key' => 'device_name', 'value' => 'my-laptop']], $login->refresh()->extra_fields);
    }

    public function test_a_rerun_keeps_a_default_auth_someone_set_to_none(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $project = $this->createOfficialProject($admin);
        $login = $project->authAreas()->where('is_default', true)->sole()->logins()->sole();
        $login->update(['auth_type' => AuthType::None, 'auth_config' => null]);

        $this->createOfficialProject($admin);

        $login->refresh();
        $this->assertSame(AuthType::None, $login->auth_type);
        $this->assertNull($login->auth_config);
    }

    public function test_command_fails_without_an_owner(): void
    {
        $this->artisan('postboy:official-project')
            ->expectsOutputToContain('No owner found')
            ->assertFailed();

        $this->assertDatabaseCount('projects', 0);
    }

    public function test_command_adds_every_existing_account_view_only_and_admins_with_edit_rights(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $otherAdmin = User::factory()->create(['is_admin' => true]);
        $people = User::factory()->count(3)->create();

        $project = $this->createOfficialProject($admin);

        foreach ($people as $person) {
            $member = $project->members()->where('user_id', $person->id)->sole();
            $this->assertSame(ProjectRole::Qa, $member->role);
            $this->assertFalse($member->canEdit());
        }
        $this->assertTrue($project->members()->where('user_id', $otherAdmin->id)->sole()->canEdit());
        $this->assertSame(5, $project->members()->count());

        // A second run adds nothing and changes nothing.
        $this->artisan('postboy:official-project')->expectsOutputToContain('Added 0 accounts')->assertSuccessful();
        $this->assertSame(5, $project->members()->count());
    }

    public function test_an_existing_member_can_read_the_project_but_cannot_edit_it(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $person = User::factory()->create();
        $project = $this->createOfficialProject($admin);

        $this->actingAs($person)->getJson("/api/projects/{$project->id}")->assertOk();
        $this->actingAs($person)->putJson("/api/projects/{$project->id}", ['name' => 'Renamed'])->assertNotFound();
        $this->actingAs($person)->postJson("/api/projects/{$project->id}/folders", ['name' => 'Mine'])->assertNotFound();
        $this->actingAs($admin)->postJson("/api/projects/{$project->id}/folders", ['name' => 'Admin folder'])->assertCreated();
    }

    public function test_a_registered_account_joins_view_only(): void
    {
        config(['app.registration_enabled' => true]);
        $project = $this->createOfficialProject(User::factory()->create(['is_admin' => true]));

        $this->postJson('/api/auth/register', [
            'name' => 'Ada Lovelace',
            'email' => 'ada@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ])->assertCreated();

        $ada = User::query()->where('email', 'ada@example.com')->sole();
        $member = $project->members()->where('user_id', $ada->id)->sole();
        $this->assertSame(ProjectRole::Qa, $member->role);
        $this->assertFalse($member->canEdit());
        $this->actingAs($ada)->postJson("/api/projects/{$project->id}/folders", ['name' => 'Mine'])->assertNotFound();
    }

    public function test_an_account_created_by_an_admin_joins_view_only(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $project = $this->createOfficialProject($admin);

        $this->actingAs($admin)->postJson('/api/admin/users', [
            'name' => 'New User',
            'email' => 'new@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ])->assertCreated();

        $new = User::query()->where('email', 'new@example.com')->sole();
        $this->assertSame(ProjectRole::Qa, $project->members()->where('user_id', $new->id)->sole()->role);
    }

    public function test_an_invited_account_joins_view_only(): void
    {
        $official = $this->createOfficialProject(User::factory()->create(['is_admin' => true]));
        $owner = User::factory()->create();
        $other = $this->createOwnedProject($owner);

        $this->actingAs($owner)->postJson("/api/projects/{$other->id}/members", [
            'name' => 'Jordan Q',
            'email' => 'jordan.q@example.test',
            'role' => 'backend',
        ])->assertCreated();

        $jordan = User::query()->where('email', 'jordan.q@example.test')->sole();
        $member = $official->members()->where('user_id', $jordan->id)->sole();
        $this->assertSame(ProjectRole::Qa, $member->role);
        $this->assertFalse($member->canEdit());
    }

    public function test_an_account_invited_into_the_official_project_itself_is_added_once(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $official = $this->createOfficialProject($admin);

        $this->actingAs($admin)->postJson("/api/projects/{$official->id}/members", [
            'name' => 'Jordan Q',
            'email' => 'jordan.q@example.test',
            'role' => 'backend',
        ])->assertCreated();

        $jordan = User::query()->where('email', 'jordan.q@example.test')->sole();
        $this->assertSame(1, $official->members()->where('user_id', $jordan->id)->count());
    }

    // Guard: passes before and after this item; it pins that no official project means nothing is added.
    public function test_an_instance_without_the_project_adds_no_membership(): void
    {
        $owner = User::factory()->create();
        $other = $this->createOwnedProject($owner);

        $this->actingAs($owner)->postJson("/api/projects/{$other->id}/members", [
            'name' => 'Jordan Q',
            'email' => 'jordan.q@example.test',
            'role' => 'qa',
        ])->assertCreated();

        $this->assertNull(app(OfficialProjectService::class)->officialProject());
        $this->assertDatabaseCount('project_members', 2);
    }

    public function test_a_member_cannot_create_an_integration_with_the_reserved_key(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);

        $this->actingAs($owner)->postJson("/api/projects/{$project->id}/integrations", ['key' => 'postboy'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['key' => 'This key is reserved.']);

        $this->assertDatabaseCount('project_integrations', 0);
    }

    public function test_a_squatted_key_marks_no_official_project_and_the_command_refuses_it(): void
    {
        config(['app.registration_enabled' => true]);
        $admin = User::factory()->create(['is_admin' => true]);
        $squatter = User::factory()->create();
        $project = $this->createOwnedProject($squatter);
        // Written directly: the API refuses the key, so this stands in for one made before it was reserved.
        ProjectIntegration::query()->create([
            'project_id' => $project->id,
            'key' => 'postboy',
            'token_hash' => hash('sha256', 'pbi_squat'),
            'token_last_four' => 'quat',
            'created_by' => $squatter->id,
        ]);

        $this->postJson('/api/auth/register', [
            'name' => 'Ada Lovelace',
            'email' => 'ada@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ])->assertCreated();

        $this->assertNull(app(OfficialProjectService::class)->officialProject());
        $this->assertSame(1, $project->members()->count());

        $this->artisan('postboy:official-project', ['--owner' => $admin->email])
            ->expectsOutputToContain('was not created by an admin')
            ->assertFailed();
        $this->assertSame(1, $project->members()->count());
    }

    public function test_existing_only_never_creates_the_project_or_prints_a_code(): void
    {
        User::factory()->create(['is_admin' => true]);

        $this->artisan('postboy:official-project', ['--existing-only' => true])
            ->expectsOutputToContain('does not exist yet')
            ->doesntExpectOutputToContain('pbi_')
            ->assertSuccessful();

        $this->assertDatabaseCount('projects', 0);
        $this->assertSame(0, ProjectIntegration::query()->count());
    }

    public function test_existing_only_refreshes_an_existing_project_without_a_code(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $project = $this->createOfficialProject($admin);
        $member = User::factory()->create();
        $project->members()->where('user_id', $member->id)->delete();

        $this->artisan('postboy:official-project', ['--existing-only' => true])
            ->expectsOutputToContain('already exists')
            ->doesntExpectOutputToContain('pbi_')
            ->assertSuccessful();

        $this->assertSame(1, Project::query()->where('name', 'Postboy API')->count());
        $this->assertTrue($project->members()->where('user_id', $member->id)->exists());
    }

    public function test_command_refuses_an_owner_who_is_not_an_admin(): void
    {
        $person = User::factory()->create();

        $this->artisan('postboy:official-project', ['--owner' => $person->email])
            ->expectsOutputToContain('is not an admin')
            ->assertFailed();

        $this->assertDatabaseCount('projects', 0);
    }

    public function test_cancelling_an_invite_deletes_the_account_despite_its_official_membership(): void
    {
        $official = $this->createOfficialProject(User::factory()->create(['is_admin' => true]));
        $owner = User::factory()->create();
        $other = $this->createOwnedProject($owner);

        $memberId = $this->actingAs($owner)->postJson("/api/projects/{$other->id}/members", [
            'name' => 'Wrong Person',
            'email' => 'wrong@example.test',
            'role' => 'qa',
        ])->assertCreated()->json('data.id');

        $this->actingAs($owner)->deleteJson("/api/members/{$memberId}")->assertNoContent();

        $this->assertDatabaseMissing('users', ['email' => 'wrong@example.test']);
        $this->assertSame(0, $official->members()->whereHas('user', fn ($q) => $q->where('email', 'wrong@example.test'))->count());
    }

    public function test_a_view_only_member_sees_only_themselves_and_the_editors(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $viewer = User::factory()->create();
        $otherViewer = User::factory()->create();
        $official = $this->createOfficialProject($admin);

        $ids = collect($this->actingAs($viewer)->getJson("/api/projects/{$official->id}/members")->assertOk()->json('data'))
            ->pluck('user.id');

        $this->assertContains($viewer->id, $ids);
        $this->assertContains($admin->id, $ids);
        $this->assertNotContains($otherViewer->id, $ids);

        $adminIds = collect($this->actingAs($admin)->getJson("/api/projects/{$official->id}/members")->assertOk()->json('data'))
            ->pluck('user.id');
        $this->assertContains($otherViewer->id, $adminIds);
        $this->actingAs($viewer)->getJson("/api/projects/{$official->id}")->assertOk()->assertJsonPath('data.member_count', 3);
    }

    public function test_the_project_resource_marks_only_the_official_project(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $official = $this->createOfficialProject($admin);
        $own = $this->createOwnedProject($admin);

        $projects = collect($this->actingAs($admin)->getJson('/api/projects')->assertOk()->json('data'))->keyBy('id');

        $this->assertTrue($projects[$official->id]['is_official']);
        $this->assertFalse($projects[$own->id]['is_official']);
    }

    public function test_scramble_serves_no_docs_routes(): void
    {
        $this->assertFalse(Route::has('scramble.docs.ui'));
        $this->assertFalse(Route::has('scramble.docs.document'));
    }

    public function test_someone_who_is_not_a_member_gets_404_for_the_project(): void
    {
        $project = $this->createOfficialProject(User::factory()->create(['is_admin' => true]));
        $stranger = User::factory()->create();

        $this->actingAs($stranger)->getJson("/api/projects/{$project->id}")->assertNotFound();
    }
}
