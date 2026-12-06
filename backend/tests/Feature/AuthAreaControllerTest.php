<?php

namespace Tests\Feature;

use App\Models\AuthArea;
use App\Models\AuthAreaTarget;
use App\Models\AuthLogin;
use App\Models\AuthLoginSelection;
use App\Models\Endpoint;
use App\Models\Folder;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\ScenarioStep;
use App\Models\ScenarioSuite;
use App\Models\User;
use App\Services\AuthLoginService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

// ADR 039 §1, §3, §9: auth areas, their folder and endpoint targets, their logins, and each person's
// active login per area. Everyone on the project reads and switches; the rest needs the edit right.
class AuthAreaControllerTest extends TestCase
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
    // GET /api/projects/{project}/auth-areas
    // -------------------------------------------------------------------------

    public function test_index_lists_the_default_area_first_with_targets_logins_and_the_viewers_active_login(): void
    {
        $default = $this->defaultLogin();
        $folder = Folder::factory()->create(['project_id' => $this->project->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);
        $tenant = AuthArea::factory()->create(['project_id' => $this->project->id, 'name' => 'Tenant API']);
        AuthAreaTarget::query()->create(['auth_area_id' => $tenant->id, 'project_id' => $this->project->id, 'folder_id' => $folder->id]);
        AuthAreaTarget::query()->create(['auth_area_id' => $tenant->id, 'project_id' => $this->project->id, 'endpoint_id' => $endpoint->id]);
        $seller = AuthLogin::factory()->create(['auth_area_id' => $tenant->id, 'name' => 'Seller', 'position' => 0]);
        $buyer = AuthLogin::factory()->create(['auth_area_id' => $tenant->id, 'name' => 'Buyer', 'position' => 1]);
        AuthLoginSelection::query()->create(['user_id' => $this->owner->id, 'auth_area_id' => $tenant->id, 'auth_login_id' => $buyer->id]);

        $this->actingAs($this->owner)->getJson("/api/projects/{$this->project->id}/auth-areas")
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.name', 'Everything else')
            ->assertJsonPath('data.0.is_default', true)
            ->assertJsonPath('data.0.folder_ids', [])
            ->assertJsonPath('data.0.active_login_id', $default->id)
            ->assertJsonPath('data.0.logins.0.name', 'Default')
            ->assertJsonPath('data.0.logins.0.token_variable_key', 'token')
            ->assertJsonPath('data.1.name', 'Tenant API')
            ->assertJsonPath('data.1.is_default', false)
            ->assertJsonPath('data.1.folder_ids', [$folder->id])
            ->assertJsonPath('data.1.endpoint_ids', [$endpoint->id])
            ->assertJsonPath('data.1.logins.0.id', $seller->id)
            ->assertJsonPath('data.1.logins.1.id', $buyer->id)
            ->assertJsonPath('data.1.active_login_id', $buyer->id)
            ->assertJsonStructure(['data' => [['id', 'project_id', 'name', 'position', 'is_default', 'folder_ids', 'endpoint_ids', 'active_login_id', 'created_at', 'updated_at', 'logins' => [[
                'id', 'auth_area_id', 'name', 'position', 'auth_type', 'auth_config', 'login_endpoint_id', 'login_endpoint_detached_from',
                'token_path', 'username', 'password', 'username_field', 'password_field', 'extra_fields', 'token_variable_key', 'steps_using_count', 'created_at', 'updated_at',
            ]]]]]);
    }

    public function test_index_creates_the_default_area_for_a_project_that_has_none(): void
    {
        $this->actingAs($this->owner)->getJson("/api/projects/{$this->project->id}/auth-areas")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.is_default', true)
            ->assertJsonPath('data.0.logins', [])
            ->assertJsonPath('data.0.active_login_id', null);
        $this->assertSame(1, AuthArea::where('project_id', $this->project->id)->count());
    }

    public function test_a_member_without_edit_rights_can_list_areas(): void
    {
        $member = $this->member(canEdit: false);

        $this->actingAs($member)->getJson("/api/projects/{$this->project->id}/auth-areas")->assertOk();
    }

    public function test_index_returns_404_for_a_non_member(): void
    {
        $this->actingAs(User::factory()->create())
            ->getJson("/api/projects/{$this->project->id}/auth-areas")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $this->getJson("/api/projects/{$this->project->id}/auth-areas")->assertStatus(401);
    }

    // UX-login-delete-step-count: how many Workflow steps run as a login, for the delete dialog.
    public function test_index_counts_the_workflow_steps_set_to_run_as_each_login(): void
    {
        $area = $this->area('Tenant API');
        $seller = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'name' => 'Seller', 'position' => 0]);
        $buyer = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'name' => 'Buyer', 'position' => 1]);
        $idle = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'name' => 'Idle', 'position' => 2]);
        $suite = ScenarioSuite::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->owner->id]);
        ScenarioStep::factory()->count(3)->create(['scenario_suite_id' => $suite->id, 'auth_login_id' => $seller->id]);
        ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id, 'auth_login_id' => $buyer->id]);
        // A step with no login of its own follows the runner's active login: it counts for none.
        ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id, 'auth_login_id' => null]);

        $response = $this->actingAs($this->owner)->getJson("/api/projects/{$this->project->id}/auth-areas")->assertOk();

        $counts = collect($response->json('data'))->firstWhere('name', 'Tenant API')['logins'];
        $this->assertSame(
            ['Seller' => 3, 'Buyer' => 1, 'Idle' => 0],
            collect($counts)->pluck('steps_using_count', 'name')->all(),
        );
    }

    public function test_index_counts_steps_without_a_query_per_login(): void
    {
        $area = $this->area('Tenant API');
        $suite = ScenarioSuite::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->owner->id]);
        $firstLogin = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'position' => 0]);
        ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id, 'auth_login_id' => $firstLogin->id]);

        // The first listing also creates the default area; measure a settled one.
        $this->actingAs($this->owner)->getJson("/api/projects/{$this->project->id}/auth-areas")->assertOk();
        DB::enableQueryLog();
        $this->actingAs($this->owner)->getJson("/api/projects/{$this->project->id}/auth-areas")->assertOk();
        $queriesWithOneLogin = count(DB::getQueryLog());

        foreach (range(1, 4) as $position) {
            $login = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'position' => $position]);
            ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id, 'auth_login_id' => $login->id]);
        }
        DB::flushQueryLog();
        $this->actingAs($this->owner)->getJson("/api/projects/{$this->project->id}/auth-areas")->assertOk();

        $this->assertSame($queriesWithOneLogin, count(DB::getQueryLog()));
    }

    public function test_index_step_count_leaves_out_steps_of_deleted_workflows(): void
    {
        $area = $this->area('Tenant API');
        $login = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'name' => 'Seller', 'position' => 0]);
        $liveSuite = ScenarioSuite::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->owner->id]);
        $deletedSuite = ScenarioSuite::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->owner->id]);
        ScenarioStep::factory()->count(2)->create(['scenario_suite_id' => $liveSuite->id, 'auth_login_id' => $login->id]);
        ScenarioStep::factory()->count(3)->create(['scenario_suite_id' => $deletedSuite->id, 'auth_login_id' => $login->id]);
        $deletedSuite->delete();

        $response = $this->actingAs($this->owner)->getJson("/api/projects/{$this->project->id}/auth-areas")->assertOk();
        $logins = collect($response->json('data'))->firstWhere('name', 'Tenant API')['logins'];
        $this->assertSame(2, collect($logins)->firstWhere('name', 'Seller')['steps_using_count']);

        ScenarioSuite::withTrashed()->find($deletedSuite->id)->restore();

        $response = $this->actingAs($this->owner)->getJson("/api/projects/{$this->project->id}/auth-areas")->assertOk();
        $logins = collect($response->json('data'))->firstWhere('name', 'Tenant API')['logins'];
        $this->assertSame(5, collect($logins)->firstWhere('name', 'Seller')['steps_using_count']);
    }

    public function test_update_login_answers_a_step_count_without_deleted_workflows(): void
    {
        $area = $this->area('Tenant API');
        $login = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'name' => 'Seller', 'position' => 0]);
        $liveSuite = ScenarioSuite::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->owner->id]);
        $deletedSuite = ScenarioSuite::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->owner->id]);
        ScenarioStep::factory()->count(2)->create(['scenario_suite_id' => $liveSuite->id, 'auth_login_id' => $login->id]);
        ScenarioStep::factory()->count(3)->create(['scenario_suite_id' => $deletedSuite->id, 'auth_login_id' => $login->id]);
        $deletedSuite->delete();

        $this->actingAs($this->owner)->patchJson("/api/auth-logins/{$login->id}", ['name' => 'Seller 2'])
            ->assertOk()
            ->assertJsonPath('data.steps_using_count', 2);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/auth-areas · PATCH /api/auth-areas/{area}
    // -------------------------------------------------------------------------

    public function test_store_creates_an_area_with_folder_and_endpoint_targets(): void
    {
        $folder = Folder::factory()->create(['project_id' => $this->project->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);

        $response = $this->actingAs($this->owner)->postJson("/api/projects/{$this->project->id}/auth-areas", [
            'name' => 'Landlord API',
            'folder_ids' => [$folder->id],
            'endpoint_ids' => [$endpoint->id],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'Landlord API')
            ->assertJsonPath('data.is_default', false)
            ->assertJsonPath('data.position', 1)
            ->assertJsonPath('data.folder_ids', [$folder->id])
            ->assertJsonPath('data.endpoint_ids', [$endpoint->id])
            ->assertJsonPath('data.logins', [])
            ->assertJsonPath('data.active_login_id', null);
        $areaId = $response->json('data.id');
        $this->assertDatabaseHas('auth_area_targets', ['auth_area_id' => $areaId, 'project_id' => $this->project->id, 'folder_id' => $folder->id, 'endpoint_id' => null]);
        $this->assertDatabaseHas('auth_area_targets', ['auth_area_id' => $areaId, 'project_id' => $this->project->id, 'folder_id' => null, 'endpoint_id' => $endpoint->id]);
        // The project always keeps its default area.
        $this->assertTrue(AuthArea::where('project_id', $this->project->id)->where('is_default', true)->exists());
    }

    public function test_a_folder_picked_for_another_area_moves_there(): void
    {
        $folder = Folder::factory()->create(['project_id' => $this->project->id]);
        $tenant = $this->area('Tenant API', folderIds: [$folder->id]);
        $landlord = $this->area('Landlord API');

        $this->actingAs($this->owner)->patchJson("/api/auth-areas/{$landlord->id}", ['folder_ids' => [$folder->id]])
            ->assertOk()
            ->assertJsonPath('data.folder_ids', [$folder->id]);

        $this->assertSame(0, $tenant->targets()->count());
        $this->assertSame(1, AuthAreaTarget::where('folder_id', $folder->id)->count());
    }

    public function test_update_renames_and_replaces_targets_but_keeps_targets_it_does_not_name(): void
    {
        [$a, $b] = Folder::factory()->count(2)->create(['project_id' => $this->project->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);
        $area = $this->area('Tenant', folderIds: [$a->id], endpointIds: [$endpoint->id]);

        $this->actingAs($this->owner)->patchJson("/api/auth-areas/{$area->id}", ['name' => 'Tenant API', 'folder_ids' => [$b->id]])
            ->assertOk()
            ->assertJsonPath('data.name', 'Tenant API')
            ->assertJsonPath('data.folder_ids', [$b->id])
            ->assertJsonPath('data.endpoint_ids', [$endpoint->id]);
    }

    public function test_store_rejects_targets_from_another_project_and_local_only_endpoints(): void
    {
        $foreignFolder = Folder::factory()->create();
        $local = Endpoint::factory()->create(['project_id' => $this->project->id, 'local_owner_id' => $this->owner->id]);

        $this->actingAs($this->owner)->postJson("/api/projects/{$this->project->id}/auth-areas", [
            'name' => 'Tenant API',
            'folder_ids' => [$foreignFolder->id],
            'endpoint_ids' => [$local->id],
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['folder_ids.0', 'endpoint_ids.0']);
        $this->assertDatabaseCount('auth_area_targets', 0);
    }

    public function test_store_requires_a_name(): void
    {
        $this->actingAs($this->owner)->postJson("/api/projects/{$this->project->id}/auth-areas", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_the_default_area_takes_no_targets(): void
    {
        $default = $this->defaultLogin()->authArea;
        $folder = Folder::factory()->create(['project_id' => $this->project->id]);

        $this->actingAs($this->owner)->patchJson("/api/auth-areas/{$default->id}", ['folder_ids' => [$folder->id]])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['folder_ids']);
    }

    public function test_a_member_without_edit_rights_cannot_create_or_change_areas(): void
    {
        $member = $this->member(canEdit: false);
        $area = $this->area('Tenant API');

        $this->actingAs($member)->postJson("/api/projects/{$this->project->id}/auth-areas", ['name' => 'Mine'])->assertStatus(404);
        $this->actingAs($member)->patchJson("/api/auth-areas/{$area->id}", ['name' => 'Mine'])->assertStatus(404);
        $this->actingAs($member)->deleteJson("/api/auth-areas/{$area->id}")->assertStatus(404);

        $this->assertSame('Tenant API', $area->fresh()->name);
    }

    public function test_area_routes_return_404_to_a_non_member_and_401_without_a_token(): void
    {
        $area = $this->area('Tenant API');
        $stranger = User::factory()->create();

        $this->actingAs($stranger)->getJson("/api/auth-areas/{$area->id}")->assertStatus(404);
        $this->actingAs($stranger)->patchJson("/api/auth-areas/{$area->id}", ['name' => 'x'])->assertStatus(404);
        $this->actingAs($stranger)->postJson("/api/projects/{$this->project->id}/auth-areas", ['name' => 'x'])->assertStatus(404);

        $this->actingAs($stranger)->deleteJson("/api/auth-areas/{$area->id}")->assertStatus(404);
        $this->assertModelExists($area);

        $this->app['auth']->forgetGuards();
        $this->getJson("/api/auth-areas/{$area->id}")->assertStatus(401);
        $this->patchJson("/api/auth-areas/{$area->id}", ['name' => 'x'])->assertStatus(401);
        $this->postJson("/api/projects/{$this->project->id}/auth-areas", ['name' => 'x'])->assertStatus(401);
        $this->deleteJson("/api/auth-areas/{$area->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/auth-areas/{area}
    // -------------------------------------------------------------------------

    public function test_deleting_an_area_returns_its_targets_to_everything_else_and_removes_its_logins(): void
    {
        $folder = Folder::factory()->create(['project_id' => $this->project->id]);
        $area = $this->area('Tenant API', folderIds: [$folder->id]);
        $login = AuthLogin::factory()->create(['auth_area_id' => $area->id]);
        AuthLoginSelection::query()->create(['user_id' => $this->owner->id, 'auth_area_id' => $area->id, 'auth_login_id' => $login->id]);

        $this->actingAs($this->owner)->deleteJson("/api/auth-areas/{$area->id}")->assertNoContent();

        $this->assertModelMissing($area);
        $this->assertModelMissing($login);
        $this->assertModelExists($folder);
        $this->assertDatabaseCount('auth_area_targets', 0);
        $this->assertDatabaseCount('auth_login_selections', 0);
    }

    public function test_the_default_area_cannot_be_deleted(): void
    {
        $default = $this->defaultLogin()->authArea;

        $this->actingAs($this->owner)->deleteJson("/api/auth-areas/{$default->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['area']);
        $this->assertModelExists($default);
    }

    public function test_deleting_a_folder_or_endpoint_removes_its_target(): void
    {
        $folder = Folder::factory()->create(['project_id' => $this->project->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);
        $this->area('Tenant API', folderIds: [$folder->id], endpointIds: [$endpoint->id]);

        $folder->delete();
        $endpoint->delete();

        $this->assertDatabaseCount('auth_area_targets', 0);
    }

    // -------------------------------------------------------------------------
    // Logins: POST /api/auth-areas/{area}/auth-logins · PATCH|DELETE /api/auth-logins/{login}
    // -------------------------------------------------------------------------

    public function test_store_login_with_auth_and_automation_and_a_token_variable_named_after_it(): void
    {
        $area = $this->area('Tenant API');
        $loginEndpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);

        $response = $this->actingAs($this->owner)->postJson("/api/auth-areas/{$area->id}/auth-logins", [
            'name' => 'Seller',
            'auth_type' => 'bearer',
            'auth_config' => ['token' => '{{token_seller}}'],
            'login_endpoint_id' => $loginEndpoint->id,
            'token_path' => 'data.token',
            'username' => '{{seller_email}}',
            'password' => '{{seller_password}}',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.auth_area_id', $area->id)
            ->assertJsonPath('data.name', 'Seller')
            ->assertJsonPath('data.position', 1)
            ->assertJsonPath('data.auth_type', 'bearer')
            ->assertJsonPath('data.auth_config', ['token' => '{{token_seller}}'])
            ->assertJsonPath('data.login_endpoint_id', $loginEndpoint->id)
            ->assertJsonPath('data.login_endpoint_detached_from', null)
            ->assertJsonPath('data.username_field', 'username')
            ->assertJsonPath('data.password_field', 'password')
            ->assertJsonPath('data.token_variable_key', 'token_seller');
        $this->assertDatabaseHas('auth_logins', ['id' => $response->json('data.id'), 'token_path' => 'data.token', 'username' => '{{seller_email}}']);

        // A second login with the same name gets its own token variable.
        $this->actingAs($this->owner)->postJson("/api/auth-areas/{$area->id}/auth-logins", ['name' => 'Seller'])
            ->assertStatus(201)
            ->assertJsonPath('data.auth_type', 'none')
            ->assertJsonPath('data.token_variable_key', 'token_seller_2');
    }

    public function test_a_login_without_extra_fields_reads_an_empty_list(): void
    {
        $area = $this->area('Tenant API');

        $this->actingAs($this->owner)->postJson("/api/auth-areas/{$area->id}/auth-logins", ['name' => 'Seller'])
            ->assertStatus(201)
            ->assertJsonPath('data.extra_fields', []);
    }

    public function test_store_and_update_login_keep_extra_body_fields_in_order(): void
    {
        $area = $this->area('Tenant API');

        $created = $this->actingAs($this->owner)->postJson("/api/auth-areas/{$area->id}/auth-logins", [
            'name' => 'Seller',
            'extra_fields' => [['key' => 'device_name', 'value' => 'postboy'], ['key' => 'tenant', 'value' => '{{tenant_id}}']],
        ])
            ->assertStatus(201)
            ->assertJsonPath('data.extra_fields', [['key' => 'device_name', 'value' => 'postboy'], ['key' => 'tenant', 'value' => '{{tenant_id}}']]);
        $this->assertDatabaseHas('auth_logins', ['id' => $created->json('data.id')]);
        $this->assertSame(
            [['key' => 'device_name', 'value' => 'postboy'], ['key' => 'tenant', 'value' => '{{tenant_id}}']],
            AuthLogin::findOrFail($created->json('data.id'))->extra_fields,
        );

        // A row without a value is saved as an empty string; replacing the list replaces it whole.
        $this->actingAs($this->owner)->patchJson('/api/auth-logins/'.$created->json('data.id'), ['extra_fields' => [['key' => 'client']]])
            ->assertOk()
            ->assertJsonPath('data.extra_fields', [['key' => 'client', 'value' => '']]);

        // Other edits leave them alone; null clears them.
        $this->actingAs($this->owner)->patchJson('/api/auth-logins/'.$created->json('data.id'), ['name' => 'Buyer'])
            ->assertOk()
            ->assertJsonPath('data.extra_fields', [['key' => 'client', 'value' => '']]);
        $this->actingAs($this->owner)->patchJson('/api/auth-logins/'.$created->json('data.id'), ['extra_fields' => null])
            ->assertOk()
            ->assertJsonPath('data.extra_fields', []);
    }

    public function test_extra_body_fields_are_validated(): void
    {
        $area = $this->area('Tenant API');
        $login = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'extra_fields' => [['key' => 'email', 'value' => 'x']], 'username_field' => 'user']);

        $this->actingAs($this->owner)->postJson("/api/auth-areas/{$area->id}/auth-logins", ['name' => 'Seller', 'extra_fields' => [['value' => 'a']]])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['extra_fields.0.key']);
        $this->actingAs($this->owner)->postJson("/api/auth-areas/{$area->id}/auth-logins", ['name' => 'Seller', 'extra_fields' => 'device_name'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['extra_fields']);
        $this->actingAs($this->owner)->postJson("/api/auth-areas/{$area->id}/auth-logins", [
            'name' => 'Seller',
            'extra_fields' => array_map(fn (int $i): array => ['key' => "k{$i}", 'value' => 'v'], range(1, 21)),
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['extra_fields']);

        // The username and password field names are taken, and a key can't repeat.
        $this->actingAs($this->owner)->postJson("/api/auth-areas/{$area->id}/auth-logins", ['name' => 'Seller', 'extra_fields' => [['key' => 'username', 'value' => 'a']]])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['extra_fields']);
        $this->actingAs($this->owner)->patchJson("/api/auth-logins/{$login->id}", ['extra_fields' => [['key' => 'password', 'value' => 'a']]])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['extra_fields']);
        $this->actingAs($this->owner)->patchJson("/api/auth-logins/{$login->id}", ['extra_fields' => [['key' => 'a', 'value' => '1'], ['key' => 'a', 'value' => '2']]])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['extra_fields']);
        // Renaming a field name onto a saved extra key clashes too.
        $this->actingAs($this->owner)->patchJson("/api/auth-logins/{$login->id}", ['username_field' => 'email'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['extra_fields']);
        $this->assertSame([['key' => 'email', 'value' => 'x']], $login->fresh()->extra_fields);
    }

    public function test_a_member_without_edit_rights_cannot_set_extra_body_fields(): void
    {
        $login = AuthLogin::factory()->create(['auth_area_id' => $this->area('Tenant API')->id]);
        $viewer = $this->member(canEdit: false);

        $this->actingAs($viewer)->patchJson("/api/auth-logins/{$login->id}", ['extra_fields' => [['key' => 'a', 'value' => 'b']]])
            ->assertStatus(404);
        $this->assertNull($login->fresh()->extra_fields);
    }

    public function test_store_login_validates_its_fields(): void
    {
        $area = $this->area('Tenant API');
        $foreign = Endpoint::factory()->create();
        AuthLogin::factory()->create(['auth_area_id' => $area->id, 'token_variable_key' => 'token_admin']);

        $this->actingAs($this->owner)->postJson("/api/auth-areas/{$area->id}/auth-logins", ['auth_type' => 'inherit'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name', 'auth_type']);
        $this->actingAs($this->owner)->postJson("/api/auth-areas/{$area->id}/auth-logins", [
            'name' => 'Admin',
            'login_endpoint_id' => $foreign->id,
            'token_variable_key' => 'TOKEN_ADMIN',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['login_endpoint_id', 'token_variable_key']);
    }

    public function test_store_and_update_login_answer_with_the_steps_using_it(): void
    {
        $area = $this->area('Tenant API');
        $login = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'name' => 'Seller']);
        $suite = ScenarioSuite::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->owner->id]);
        ScenarioStep::factory()->count(2)->create(['scenario_suite_id' => $suite->id, 'auth_login_id' => $login->id]);

        $this->actingAs($this->owner)->patchJson("/api/auth-logins/{$login->id}", ['name' => 'Seller 2'])
            ->assertOk()
            ->assertJsonPath('data.steps_using_count', 2);
        $this->actingAs($this->owner)->postJson("/api/auth-areas/{$area->id}/auth-logins", ['name' => 'Buyer'])
            ->assertCreated()
            ->assertJsonPath('data.steps_using_count', 0);
    }

    public function test_update_login_and_picking_a_login_endpoint_clears_the_sync_deleted_note(): void
    {
        $login = AuthLogin::factory()->create(['auth_area_id' => $this->area('Tenant API')->id, 'login_endpoint_detached_from' => 'POST /api/gone']);
        $endpoint = Endpoint::factory()->create(['project_id' => $this->project->id]);

        $this->actingAs($this->owner)->patchJson("/api/auth-logins/{$login->id}", ['name' => 'Buyer'])
            ->assertOk()
            ->assertJsonPath('data.name', 'Buyer')
            ->assertJsonPath('data.login_endpoint_detached_from', 'POST /api/gone');

        $this->actingAs($this->owner)->patchJson("/api/auth-logins/{$login->id}", ['login_endpoint_id' => $endpoint->id, 'username_field' => 'email'])
            ->assertOk()
            ->assertJsonPath('data.login_endpoint_id', $endpoint->id)
            ->assertJsonPath('data.login_endpoint_detached_from', null)
            ->assertJsonPath('data.username_field', 'email');
    }

    public function test_update_login_validates_its_fields(): void
    {
        $area = $this->area('Tenant API');
        $login = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'token_variable_key' => 'token_seller']);
        AuthLogin::factory()->create(['auth_area_id' => $this->defaultLogin()->auth_area_id, 'token_variable_key' => 'token_admin']);
        $foreign = Endpoint::factory()->create();
        $local = Endpoint::factory()->create(['project_id' => $this->project->id, 'local_owner_id' => $this->owner->id]);

        // A login is shared, so a member's local-only endpoint can't be its login endpoint (ADR 037 §3).
        $this->actingAs($this->owner)->patchJson("/api/auth-logins/{$login->id}", ['login_endpoint_id' => $local->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['login_endpoint_id' => "Pick one of this project's shared endpoints."]);
        $this->actingAs($this->owner)->patchJson("/api/auth-logins/{$login->id}", [
            'token_variable_key' => 'token_admin',
            'login_endpoint_id' => $foreign->id,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['token_variable_key', 'login_endpoint_id']);
        $this->actingAs($this->owner)->patchJson("/api/auth-logins/{$login->id}", ['auth_type' => 'inherit'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['auth_type']);
        $this->assertSame('token_seller', $login->fresh()->token_variable_key);
    }

    public function test_the_default_areas_last_login_cannot_be_deleted(): void
    {
        $default = $this->defaultLogin();

        $this->actingAs($this->owner)->deleteJson("/api/auth-logins/{$default->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['login']);
        $this->assertModelExists($default);

        // With a second login there, either one can go.
        AuthLogin::factory()->create(['auth_area_id' => $default->auth_area_id, 'position' => 1]);
        $this->actingAs($this->owner)->deleteJson("/api/auth-logins/{$default->id}")->assertNoContent();
    }

    public function test_deleting_the_active_login_puts_its_users_back_on_the_areas_first_login(): void
    {
        $area = $this->area('Tenant API');
        $first = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'position' => 0]);
        $second = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'position' => 1]);
        AuthLoginSelection::query()->create(['user_id' => $this->owner->id, 'auth_area_id' => $area->id, 'auth_login_id' => $second->id]);

        $this->actingAs($this->owner)->deleteJson("/api/auth-logins/{$second->id}")->assertNoContent();

        $this->assertModelMissing($second);
        $this->actingAs($this->owner)->getJson("/api/auth-areas/{$area->id}")
            ->assertJsonPath('data.active_login_id', $first->id);
    }

    public function test_a_member_without_edit_rights_cannot_manage_logins(): void
    {
        $member = $this->member(canEdit: false);
        $area = $this->area('Tenant API');
        $login = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'name' => 'Seller']);

        $this->actingAs($member)->postJson("/api/auth-areas/{$area->id}/auth-logins", ['name' => 'Mine'])->assertStatus(404);
        $this->actingAs($member)->patchJson("/api/auth-logins/{$login->id}", ['name' => 'Mine'])->assertStatus(404);
        $this->actingAs($member)->deleteJson("/api/auth-logins/{$login->id}")->assertStatus(404);

        $this->assertSame('Seller', $login->fresh()->name);
    }

    public function test_login_routes_return_404_to_a_non_member_and_401_without_a_token(): void
    {
        $area = $this->area('Tenant API');
        $login = AuthLogin::factory()->create(['auth_area_id' => $area->id]);
        $stranger = User::factory()->create();

        $this->actingAs($stranger)->postJson("/api/auth-areas/{$area->id}/auth-logins", ['name' => 'x'])->assertStatus(404);
        $this->actingAs($stranger)->patchJson("/api/auth-logins/{$login->id}", ['name' => 'x'])->assertStatus(404);
        $this->actingAs($stranger)->postJson("/api/auth-logins/{$login->id}/activate")->assertStatus(404);
        $this->actingAs($stranger)->deleteJson("/api/auth-logins/{$login->id}")->assertStatus(404);
        $this->assertModelExists($login);

        $this->app['auth']->forgetGuards();
        $this->deleteJson("/api/auth-logins/{$login->id}")->assertStatus(401);
        $this->postJson("/api/auth-areas/{$area->id}/auth-logins", ['name' => 'x'])->assertStatus(401);
        $this->patchJson("/api/auth-logins/{$login->id}", ['name' => 'x'])->assertStatus(401);
        $this->postJson("/api/auth-logins/{$login->id}/activate")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/auth-logins/{login}/activate
    // -------------------------------------------------------------------------

    public function test_any_member_switches_their_own_login_without_changing_a_teammates(): void
    {
        $member = $this->member(canEdit: false);
        $area = $this->area('Tenant API');
        $seller = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'position' => 0]);
        $buyer = AuthLogin::factory()->create(['auth_area_id' => $area->id, 'position' => 1]);

        $this->actingAs($member)->postJson("/api/auth-logins/{$buyer->id}/activate")
            ->assertOk()
            ->assertJsonPath('data.id', $area->id)
            ->assertJsonPath('data.active_login_id', $buyer->id);
        // Switching again rewrites the one row.
        $this->actingAs($member)->postJson("/api/auth-logins/{$seller->id}/activate")->assertOk();
        $this->actingAs($member)->postJson("/api/auth-logins/{$buyer->id}/activate")->assertOk();

        $this->assertSame(1, AuthLoginSelection::where('user_id', $member->id)->count());
        $this->actingAs($this->owner)->getJson("/api/auth-areas/{$area->id}")
            ->assertJsonPath('data.active_login_id', $seller->id);
    }

    public function test_removing_a_member_removes_their_login_selections_in_that_project(): void
    {
        $member = $this->member(canEdit: true);
        $area = $this->area('Tenant API');
        $login = AuthLogin::factory()->create(['auth_area_id' => $area->id]);
        $this->actingAs($member)->postJson("/api/auth-logins/{$login->id}/activate")->assertOk();
        $membership = ProjectMember::where('project_id', $this->project->id)->where('user_id', $member->id)->firstOrFail();

        $this->actingAs($this->owner)->deleteJson("/api/members/{$membership->id}")->assertNoContent();

        $this->assertSame(0, AuthLoginSelection::where('user_id', $member->id)->count());
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    private function defaultLogin(): AuthLogin
    {
        return app(AuthLoginService::class)->defaultLoginFor($this->project);
    }

    /** @param list<string> $folderIds @param list<string> $endpointIds */
    private function area(string $name, array $folderIds = [], array $endpointIds = []): AuthArea
    {
        $area = AuthArea::factory()->create(['project_id' => $this->project->id, 'name' => $name]);
        foreach ($folderIds as $id) {
            AuthAreaTarget::query()->create(['auth_area_id' => $area->id, 'project_id' => $this->project->id, 'folder_id' => $id]);
        }
        foreach ($endpointIds as $id) {
            AuthAreaTarget::query()->create(['auth_area_id' => $area->id, 'project_id' => $this->project->id, 'endpoint_id' => $id]);
        }

        return $area;
    }

    private function member(bool $canEdit): User
    {
        $user = User::factory()->create();
        ProjectMember::factory()->create([
            'project_id' => $this->project->id,
            'user_id' => $user->id,
            'role' => 'qa',
            'edit_override' => $canEdit ? true : null,
        ]);

        return $user;
    }
}
