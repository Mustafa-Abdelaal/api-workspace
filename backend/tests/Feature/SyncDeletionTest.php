<?php

namespace Tests\Feature;

use App\Models\AuthArea;
use App\Models\AuthAreaTarget;
use App\Models\Endpoint;
use App\Models\EndpointExample;
use App\Models\Field;
use App\Models\Folder;
use App\Models\IntegrationContract;
use App\Models\IntegrationUserToken;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\ProjectMember;
use App\Models\RequestHistoryEntry;
use App\Models\Resource;
use App\Models\ScenarioStep;
use App\Models\ScenarioSuite;
use App\Models\User;
use App\Services\AuthLoginService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Sync deletes for real (ADR 037 §5, §6.4): the delete path and what goes with an endpoint, the
 *  Workflow detach and its note, the Login Token Automation marker, and the safety net on the push
 *  and on contract removal. */
class SyncDeletionTest extends TestCase
{
    use RefreshDatabase;

    private const TOKEN = 'pbi_0123456789abcdefghijklmnopqrstuvwxyzABCD';

    private const PERSONAL = 'pbu_0123456789abcdefghijklmnopqrstuvwxyzABCD';

    private User $owner;

    private Project $project;

    private ProjectIntegration $integration;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = User::factory()->create(['name' => 'Olivia']);
        $this->project = $this->createOwnedProject($this->owner);
        $this->integration = ProjectIntegration::factory()->create([
            'project_id' => $this->project->id,
            'key' => 'rx',
            'token_hash' => hash('sha256', self::TOKEN),
            'created_by' => $this->owner->id,
        ]);
    }

    private function push(array $paths, array $body = [], string $token = self::TOKEN): TestResponse
    {
        return $this->putJson('/api/integrations/rx/sync', [
            ...$body,
            'spec' => [
                'openapi' => '3.1.0',
                'info' => ['title' => 'RX', 'version' => '1.0.0'],
                'paths' => $paths,
                'components' => ['schemas' => [
                    'GoneResource' => ['type' => 'object', 'properties' => ['id' => ['type' => 'integer'], 'note' => ['$ref' => '#/components/schemas/NoteResource']]],
                    'NoteResource' => ['type' => 'object', 'properties' => ['text' => ['type' => 'string']]],
                    'KeptResource' => ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']]],
                    'GoneRequest' => ['type' => 'object', 'properties' => ['name' => ['type' => 'string']], 'required' => ['name']],
                ]],
            ],
        ], ['Authorization' => 'Bearer '.$token]);
    }

    /** `count` plain GET endpoints, `/api/items/0` … */
    private function items(int $count): array
    {
        $paths = [];
        for ($i = 0; $i < $count; $i++) {
            $paths["/api/items/{$i}"] = ['get' => ['responses' => ['204' => ['description' => '']]]];
        }

        return $paths;
    }

    /** A kept endpoint plus `POST /api/gone`, filed under the `Gone` tag, with a request body and a
     *  response Resource only it uses (which nests another). */
    private function withGone(): array
    {
        return [
            '/api/kept' => ['get' => [
                'tags' => ['Gone'],
                'responses' => ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => ['$ref' => '#/components/schemas/KeptResource']]]]]],
            ],
            '/api/gone' => ['post' => [
                'tags' => ['Gone'],
                'requestBody' => ['content' => ['application/json' => ['schema' => ['$ref' => '#/components/schemas/GoneRequest']]]],
                'responses' => ['201' => ['description' => '', 'content' => ['application/json' => ['schema' => ['$ref' => '#/components/schemas/GoneResource']]]]],
            ]],
        ];
    }

    private function endpoint(string $key): ?Endpoint
    {
        return Endpoint::where('project_id', $this->project->id)->where('source_key', $key)->first();
    }

    private function stepBoundTo(Endpoint $endpoint, string $workflow = 'Checkout'): ScenarioStep
    {
        $suite = ScenarioSuite::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->owner->id, 'name' => $workflow]);

        return ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id, 'endpoint_id' => $endpoint->id, 'label' => 'Create', 'method' => 'POST', 'url' => '/api/gone']);
    }

    // -------------------------------------------------------------------------
    // The delete path
    // -------------------------------------------------------------------------

    public function test_a_deleted_endpoint_takes_everything_that_hangs_off_it_and_detaches_workflows(): void
    {
        $this->push($this->withGone())->assertStatus(200);
        $gone = $this->endpoint('POST /api/gone');
        $gone->update(['chain_rules' => [['json_path' => '$.id', 'variable_key' => 'id', 'scope' => 'env']]]);
        $dto = $gone->requestDTO;
        $dtoFieldIds = $dto->fields()->pluck('id')->all();
        $responseResource = Resource::where('source_key', 'schema:GoneResource')->firstOrFail();
        $nested = Resource::where('source_key', 'schema:NoteResource')->firstOrFail();
        $folder = Folder::where('project_id', $this->project->id)->where('name', 'Gone')->firstOrFail();
        $this->assertTrue($folder->generated);
        $example = EndpointExample::factory()->create(['endpoint_id' => $gone->id]);
        $history = RequestHistoryEntry::factory()->create(['endpoint_id' => $gone->id]);
        $step = $this->stepBoundTo($gone);
        $auth = app(AuthLoginService::class)->defaultLoginFor($this->project);
        $auth->update(['login_endpoint_id' => $gone->id]);
        $manualFolder = Folder::factory()->create(['project_id' => $this->project->id, 'name' => 'Mine']);
        $manual = Endpoint::factory()->create(['project_id' => $this->project->id, 'folder_id' => $manualFolder->id]);
        $manualResource = Resource::factory()->create(['project_id' => $this->project->id]);

        $this->push(['/api/kept' => $this->withGone()['/api/kept']])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.summary.removed', 1)
            ->assertJsonPath('data.summary.deleted', 1)
            ->assertJsonPath('data.summary.detached_steps', 1)
            ->assertJsonPath('data.deleted', [['key' => 'POST /api/gone', 'name' => $gone->name]])
            ->assertJsonPath('data.detached_steps', [[
                'step_id' => $step->id,
                'label' => 'Create',
                'workflow_id' => $step->scenario_suite_id,
                'workflow' => 'Checkout',
                'endpoint' => 'POST /api/gone',
            ]]);

        $this->assertModelMissing($gone);
        $this->assertModelMissing($dto);
        $this->assertSame(0, Field::whereIn('id', $dtoFieldIds)->count(), 'the request DTO fields go with it');
        $this->assertModelMissing($example);
        $this->assertModelMissing($history);
        $this->assertModelMissing($responseResource);
        $this->assertModelMissing($nested, 'freed by the deleted Resource');
        $this->assertModelMissing($folder, 'a generated folder left empty goes');
        $this->assertNotNull(Resource::where('source_key', 'schema:KeptResource')->first());

        $step->refresh();
        $this->assertSame([null, 'POST /api/gone', null, null], [$step->endpoint_id, $step->detached_from, $step->detached_dismissed_by, $step->detached_dismissed_at]);
        $this->assertSame(['POST', '/api/gone'], [$step->method->value, $step->url], 'the step keeps sending its own request');
        $auth->refresh();
        $this->assertSame([null, 'POST /api/gone'], [$auth->login_endpoint_id, $auth->login_endpoint_detached_from]);

        $this->assertModelExists($manual);
        $this->assertModelExists($manualFolder);
        $this->assertModelExists($manualResource);
    }

    public function test_a_step_of_a_deleted_workflow_is_detached_but_not_reported(): void
    {
        $this->push($this->withGone())->assertStatus(200);
        $step = $this->stepBoundTo($this->endpoint('POST /api/gone'));
        $step->suite->delete();

        $this->push(['/api/kept' => $this->withGone()['/api/kept']])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.summary.detached_steps', 0)
            ->assertJsonPath('data.detached_steps', []);

        // Undo brings the Workflow back with the step already detached.
        $step->refresh();
        $this->assertSame([null, 'POST /api/gone'], [$step->endpoint_id, $step->detached_from]);
    }

    public function test_a_resource_or_folder_still_in_use_stays(): void
    {
        $this->push($this->withGone())->assertStatus(200);
        $gone = $this->endpoint('POST /api/gone');
        $folder = $gone->folder;
        // A person linked the Resource to a hand-made endpoint and filed one in the folder.
        $resource = Resource::where('source_key', 'schema:GoneResource')->firstOrFail();
        Endpoint::factory()->create(['project_id' => $this->project->id, 'resource_id' => $resource->id, 'folder_id' => $folder->id]);

        $this->push(['/api/kept' => $this->withGone()['/api/kept']])->assertStatus(200)->assertJsonPath('data.summary.deleted', 1);

        $this->assertModelExists($resource);
        $this->assertModelExists($folder);
    }

    public function test_a_request_dto_another_endpoint_uses_as_its_schema_moves_to_it(): void
    {
        $this->push($this->withGone())->assertStatus(200);
        $dto = $this->endpoint('POST /api/gone')->requestDTO;
        $fieldIds = $dto->fields()->pluck('id')->all();
        $user = Endpoint::factory()->create(['project_id' => $this->project->id, 'request_schema_id' => $dto->id]);

        $this->push(['/api/kept' => $this->withGone()['/api/kept']])->assertStatus(200)->assertJsonPath('data.summary.deleted', 1);

        $this->assertSame($user->id, $dto->fresh()->endpoint_id, 'kept, owned by the endpoint that used it');
        $this->assertNull($user->fresh()->request_schema_id);
        $this->assertSame($fieldIds, $dto->fresh()->fields()->pluck('id')->all());
    }

    public function test_a_hand_made_folder_is_never_deleted_even_when_empty(): void
    {
        $this->push($this->withGone())->assertStatus(200);
        $gone = $this->endpoint('POST /api/gone');
        $mine = Folder::factory()->create(['project_id' => $this->project->id, 'name' => 'Mine']);
        $gone->update(['folder_id' => $mine->id]);

        $this->push(['/api/kept' => $this->withGone()['/api/kept']])->assertStatus(200);

        $this->assertModelExists($mine);
    }

    // -------------------------------------------------------------------------
    // Single-endpoint tags make no folder (UX-sync-folder-fragmentation)
    // -------------------------------------------------------------------------

    /** `GET /api/{name}` for each name => tag (null: untagged). */
    private function tagged(array $tags): array
    {
        $paths = [];
        foreach ($tags as $name => $tag) {
            $paths["/api/{$name}"] = ['get' => [...($tag === null ? [] : ['tags' => [$tag]]), 'responses' => ['204' => ['description' => '']]]];
        }

        return $paths;
    }

    private function folderNamed(string $name): ?Folder
    {
        return Folder::where('project_id', $this->project->id)->where('name', $name)->first();
    }

    public function test_a_tag_that_drops_to_one_endpoint_moves_it_to_the_root_and_removes_its_generated_folder(): void
    {
        $this->push($this->tagged(['a' => 'Orders', 'b' => 'Orders']))->assertStatus(200);
        $folder = $this->folderNamed('Orders');
        $a = $this->endpoint('GET /api/a');
        $b = $this->endpoint('GET /api/b');
        $this->assertSame([$folder->id, $folder->id], [$a->folder_id, $b->folder_id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $a->id]);
        $history = RequestHistoryEntry::factory()->create(['endpoint_id' => $a->id]);

        $this->push($this->tagged(['a' => 'Orders', 'b' => 'Invoices']))->assertStatus(200)->assertJsonPath('data.summary.deleted', 0);

        $this->assertModelMissing($folder);
        $this->assertNull($this->folderNamed('Invoices'));
        $this->assertSame([$a->id, null], [$this->endpoint('GET /api/a')->id, $this->endpoint('GET /api/a')->folder_id]);
        $this->assertSame([$b->id, null], [$this->endpoint('GET /api/b')->id, $this->endpoint('GET /api/b')->folder_id]);
        $this->assertModelExists($example);
        $this->assertModelExists($history);
    }

    public function test_a_single_endpoint_tag_goes_to_the_nearest_folder_that_holds_two(): void
    {
        $this->push($this->tagged(['a' => 'Shop/Orders', 'b' => 'Shop/Orders', 'c' => 'Shop/Carts']))->assertStatus(200);

        $shop = $this->folderNamed('Shop');
        $this->assertNull($this->folderNamed('Carts'));
        $this->assertSame($shop->id, $this->endpoint('GET /api/c')->folder_id);
        $this->assertSame($this->folderNamed('Orders')->id, $this->endpoint('GET /api/a')->folder_id);
        $this->assertSame($shop->id, $this->folderNamed('Orders')->parent_id);
    }

    public function test_a_hand_made_folder_of_the_same_name_stays_when_its_tag_drops_to_one_endpoint(): void
    {
        $mine = Folder::factory()->create(['project_id' => $this->project->id, 'name' => 'Orders']);
        $this->push($this->tagged(['a' => 'Orders', 'b' => 'Orders']))->assertStatus(200);
        $a = $this->endpoint('GET /api/a');
        $this->assertSame($mine->id, $a->folder_id);
        $this->assertFalse($mine->fresh()->generated);

        $this->push($this->tagged(['a' => 'Orders', 'b' => null]))->assertStatus(200);

        $this->assertModelExists($mine);
        $this->assertSame([$a->id, null], [$this->endpoint('GET /api/a')->id, $this->endpoint('GET /api/a')->folder_id]);
        $this->assertNull($this->endpoint('GET /api/b')->folder_id);
    }

    public function test_a_tag_that_grows_from_one_endpoint_to_two_gets_its_folder_with_both_inside(): void
    {
        $this->push($this->tagged(['a' => 'Orders', 'b' => null]))->assertStatus(200);
        $a = $this->endpoint('GET /api/a');
        $b = $this->endpoint('GET /api/b');
        $this->assertNull($this->folderNamed('Orders'));
        $this->assertSame([null, null], [$a->folder_id, $b->folder_id]);

        $this->push($this->tagged(['a' => 'Orders', 'b' => 'Orders']))->assertStatus(200);

        $folder = $this->folderNamed('Orders');
        $this->assertTrue($folder->generated);
        $this->assertSame([$a->id, $folder->id], [$this->endpoint('GET /api/a')->id, $this->endpoint('GET /api/a')->folder_id]);
        $this->assertSame([$b->id, $folder->id], [$this->endpoint('GET /api/b')->id, $this->endpoint('GET /api/b')->folder_id]);
    }

    public function test_a_folder_a_login_area_targets_is_kept_with_its_endpoint_and_its_target(): void
    {
        $this->push($this->tagged(['a' => 'Orders', 'b' => 'Orders']))->assertStatus(200);
        $folder = $this->folderNamed('Orders');
        $area = AuthArea::factory()->create(['project_id' => $this->project->id, 'name' => 'Tenant API']);
        $target = AuthAreaTarget::query()->create(['auth_area_id' => $area->id, 'project_id' => $this->project->id, 'folder_id' => $folder->id]);

        // `Orders` would hold one endpoint: without the target `a` would leave and the folder go.
        $this->push($this->tagged(['a' => 'Orders', 'b' => 'Invoices']))->assertStatus(200);

        $this->assertModelExists($folder);
        $this->assertModelExists($target);
        $this->assertSame($folder->id, $this->endpoint('GET /api/a')->folder_id);
        $this->assertNull($this->endpoint('GET /api/b')->folder_id);

        // Nothing is left in it, and the target still holds the folder.
        $this->push($this->tagged(['a' => null, 'b' => null]))->assertStatus(200);
        $this->assertModelExists($folder);
        $this->assertModelExists($target);
    }

    public function test_deleting_the_last_endpoint_of_a_targeted_folder_keeps_the_folder_and_its_target(): void
    {
        $this->push($this->tagged(['a' => 'Orders', 'b' => 'Orders', 'c' => null]))->assertStatus(200);
        $folder = $this->folderNamed('Orders');
        $area = AuthArea::factory()->create(['project_id' => $this->project->id, 'name' => 'Tenant API']);
        $target = AuthAreaTarget::query()->create(['auth_area_id' => $area->id, 'project_id' => $this->project->id, 'folder_id' => $folder->id]);

        $this->push($this->tagged(['c' => null]))->assertStatus(200)->assertJsonPath('data.summary.deleted', 2);

        $this->assertModelExists($folder);
        $this->assertModelExists($target);
    }

    public function test_a_folder_holding_a_members_local_only_row_stays_when_the_shared_endpoints_leave(): void
    {
        $member = User::factory()->create();
        ProjectMember::factory()->backend()->create(['project_id' => $this->project->id, 'user_id' => $member->id]);
        IntegrationUserToken::factory()->create(['project_integration_id' => $this->integration->id, 'user_id' => $member->id, 'token_hash' => hash('sha256', self::PERSONAL)]);
        $this->push($this->tagged(['l1' => 'Orders', 'l2' => 'Orders']), token: self::PERSONAL)->assertStatus(200);
        $this->push($this->tagged(['a' => 'Orders', 'b' => 'Orders']))->assertStatus(200);
        $folder = $this->folderNamed('Orders');
        $this->assertSame([$folder->id, $folder->id], [$this->endpoint('GET /api/a')->folder_id, $this->endpoint('GET /api/l1')->folder_id]);

        $this->push($this->tagged(['a' => 'Orders', 'b' => null]))->assertStatus(200);

        $this->assertModelExists($folder);
        $this->assertNull($this->endpoint('GET /api/a')->folder_id);
        $this->assertSame($folder->id, $this->endpoint('GET /api/l1')->folder_id);
    }

    public function test_a_refused_push_rolls_the_folder_moves_back_with_the_deletions(): void
    {
        $paths = $this->tagged(['a' => 'Orders', 'b' => 'Orders']);
        $paths += $this->items(14);
        $this->push($paths)->assertStatus(200);
        $folder = $this->folderNamed('Orders');

        $this->push($this->tagged(['a' => 'Orders', 'b' => 'Invoices']))->assertStatus(409);

        $this->assertModelExists($folder);
        $this->assertSame([$folder->id, $folder->id], [$this->endpoint('GET /api/a')->folder_id, $this->endpoint('GET /api/b')->folder_id]);
        $this->assertSame(16, Endpoint::where('project_id', $this->project->id)->count());
    }

    public function test_a_dry_run_keeps_the_folder_a_move_would_empty(): void
    {
        $this->push($this->tagged(['a' => 'Orders', 'b' => 'Orders']))->assertStatus(200);
        $folder = $this->folderNamed('Orders');

        $this->push($this->tagged(['a' => 'Orders', 'b' => null]), ['dry_run' => true])->assertStatus(200)->assertJsonPath('data.status', 'dry_run');

        $this->assertModelExists($folder);
        $this->assertSame($folder->id, $this->endpoint('GET /api/b')->folder_id);
    }

    public function test_a_personal_push_collapses_its_own_folders_and_leaves_shared_rows_where_they_are(): void
    {
        $member = User::factory()->create();
        ProjectMember::factory()->backend()->create(['project_id' => $this->project->id, 'user_id' => $member->id]);
        IntegrationUserToken::factory()->create(['project_integration_id' => $this->integration->id, 'user_id' => $member->id, 'token_hash' => hash('sha256', self::PERSONAL)]);
        $this->push($this->tagged(['s1' => 'Shared', 's2' => 'Shared']))->assertStatus(200);
        $shared = $this->folderNamed('Shared');
        $this->push($this->tagged(['l1' => 'Mine', 'l2' => 'Mine']), token: self::PERSONAL)->assertStatus(200);
        $mineFolder = $this->folderNamed('Mine');
        $l1 = $this->endpoint('GET /api/l1');
        $this->assertSame($mineFolder->id, $l1->folder_id);
        $this->assertNotNull($l1->local_owner_id);

        // Its document now has one `Mine` endpoint, and files the shared ones under no tag at all.
        $this->push($this->tagged(['l1' => 'Mine', 'l2' => null, 's1' => null, 's2' => null]), token: self::PERSONAL)->assertStatus(200);

        $this->assertModelMissing($mineFolder);
        $this->assertSame([$l1->id, null], [$this->endpoint('GET /api/l1')->id, $this->endpoint('GET /api/l1')->folder_id]);
        $this->assertModelExists($shared);
        $this->assertSame([$shared->id, $shared->id], [$this->endpoint('GET /api/s1')->folder_id, $this->endpoint('GET /api/s2')->folder_id]);
        $this->assertNull($this->endpoint('GET /api/s1')->local_owner_id);
    }

    public function test_a_dry_run_lists_deletions_and_detached_steps_and_keeps_everything(): void
    {
        $this->push($this->withGone())->assertStatus(200);
        $gone = $this->endpoint('POST /api/gone');
        $step = $this->stepBoundTo($gone);

        $this->push(['/api/kept' => $this->withGone()['/api/kept']], ['dry_run' => true])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'dry_run')
            ->assertJsonPath('data.deleted', [['key' => 'POST /api/gone', 'name' => $gone->name]])
            ->assertJsonPath('data.detached_steps.0.step_id', $step->id);

        $this->assertModelExists($gone);
        $this->assertSame([$gone->id, null], [$step->fresh()->endpoint_id, $step->fresh()->detached_from]);
    }

    // -------------------------------------------------------------------------
    // The safety net
    // -------------------------------------------------------------------------

    public function test_a_push_deleting_more_than_a_quarter_and_more_than_ten_is_refused(): void
    {
        $this->push($this->items(14))->assertStatus(200);
        $before = $this->integration->fresh()->last_synced_at;
        $this->travel(1)->minutes();

        $this->push($this->items(3))
            ->assertStatus(409)
            ->assertJsonPath('message', fn (string $message) => str_contains($message, 'delete 11 of the project\'s 14 synced endpoints') && str_contains($message, 'allow_mass_delete'))
            ->assertJsonPath('data.status', 'refused')
            ->assertJsonPath('data.refused', ['deleted' => 11, 'synced' => 14])
            ->assertJsonPath('data.would_be_refused', true)
            ->assertJsonCount(11, 'data.deleted');

        $this->assertSame(14, Endpoint::where('project_id', $this->project->id)->count(), 'nothing was deleted');
        $this->assertEquals($before, $this->integration->fresh()->last_synced_at, 'a refused push is recorded nowhere');
        $this->assertCount(14, IntegrationContract::firstOrFail()->contract['endpoints'], 'nor is its contract stored');

        // A dry run is never refused, but says the real push would be.
        $this->push($this->items(3), ['dry_run' => true])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'dry_run')
            ->assertJsonPath('data.refused', null)
            ->assertJsonPath('data.would_be_refused', true)
            ->assertJsonCount(11, 'data.deleted');

        $this->push($this->items(3), ['dry_run' => true, 'allow_mass_delete' => true])
            ->assertJsonPath('data.would_be_refused', false);
        $this->push($this->items(3), ['allow_mass_delete' => true])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.would_be_refused', false)
            ->assertJsonPath('data.summary.deleted', 11);
        $this->assertSame(3, Endpoint::where('project_id', $this->project->id)->count());
    }

    public function test_the_safety_net_needs_both_more_than_a_quarter_and_more_than_ten(): void
    {
        $this->push($this->items(14))->assertStatus(200);
        // 10 of 14: more than a quarter, but not more than ten.
        $this->push($this->items(4))
            ->assertStatus(200)
            ->assertJsonPath('data.would_be_refused', false)
            ->assertJsonPath('data.summary.deleted', 10);

        $this->push($this->items(15))->assertStatus(200);
        // 11 of 15: the first count over ten trips it.
        $this->push($this->items(4), ['dry_run' => true])->assertJsonPath('data.would_be_refused', true);

        $this->push($this->items(44))->assertStatus(200);
        // 11 of 44: more than ten, but exactly a quarter.
        $this->push($this->items(33))->assertStatus(200)->assertJsonPath('data.summary.deleted', 11);
    }

    public function test_allow_mass_delete_must_be_a_boolean(): void
    {
        $this->push($this->items(1), ['allow_mass_delete' => 'yes'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('allow_mass_delete');
    }

    public function test_a_personal_push_never_trips_the_safety_net_or_deletes_shared_rows(): void
    {
        $member = User::factory()->create();
        ProjectMember::factory()->backend()->create(['project_id' => $this->project->id, 'user_id' => $member->id]);
        IntegrationUserToken::factory()->create(['project_integration_id' => $this->integration->id, 'user_id' => $member->id, 'token_hash' => hash('sha256', self::PERSONAL)]);
        $this->push($this->items(2))->assertStatus(200);
        $local = [];
        for ($i = 0; $i < 8; $i++) {
            $local["/api/mine/{$i}"] = ['get' => ['responses' => ['204' => ['description' => '']]]];
        }
        $this->push($local, token: self::PERSONAL)->assertStatus(200);

        // Drops all eight of its own local-only rows, and both shared ones.
        $this->push(['/api/other' => ['get' => ['responses' => ['204' => ['description' => '']]]]], token: self::PERSONAL)
            ->assertStatus(200)
            ->assertJsonPath('data.refused', null)
            ->assertJsonPath('data.summary.deleted', 8);

        $this->assertSame(2, Endpoint::where('project_id', $this->project->id)->whereNull('local_owner_id')->count());
    }

    public function test_removing_a_contract_uses_the_same_threshold(): void
    {
        $this->push($this->items(12), ['environment' => 'production'])->assertStatus(200);
        $this->push($this->items(1), ['environment' => 'development'])->assertStatus(200);
        $production = IntegrationContract::whereHas('environment', fn ($q) => $q->where('name', 'production'))->firstOrFail();
        $url = "/api/integrations/{$this->integration->id}/contracts/{$production->id}";

        $this->actingAs($this->owner)->getJson("{$url}/removal-preview")
            ->assertStatus(200)
            ->assertJsonCount(11, 'data.deleted')
            ->assertJsonPath('data.synced', 12)
            ->assertJsonPath('data.mass_delete', true);

        $this->actingAs($this->owner)->deleteJson($url)
            ->assertStatus(409)
            ->assertJsonPath('message', fn (string $message) => str_contains($message, 'delete 11 of the project\'s 12 synced endpoints'));
        $this->assertModelExists($production);
        $this->assertSame(12, Endpoint::where('project_id', $this->project->id)->count());

        $this->actingAs($this->owner)->deleteJson("{$url}?allow_mass_delete=1")->assertStatus(204);
        $this->assertModelMissing($production);
        $this->assertSame(1, Endpoint::where('project_id', $this->project->id)->count());
    }

    public function test_removing_a_contract_detaches_workflow_steps(): void
    {
        $this->push($this->withGone(), ['environment' => 'development'])->assertStatus(200);
        $this->push(['/api/kept' => $this->withGone()['/api/kept']], ['environment' => 'production'])->assertStatus(200);
        $step = $this->stepBoundTo($this->endpoint('POST /api/gone'));
        $development = IntegrationContract::whereHas('environment', fn ($q) => $q->where('name', 'development'))->firstOrFail();

        $this->actingAs($this->owner)->getJson("/api/integrations/{$this->integration->id}/contracts/{$development->id}/removal-preview")
            ->assertJsonPath('data.detached_steps.0.step_id', $step->id)
            ->assertJsonPath('data.mass_delete', false);
        $this->actingAs($this->owner)->deleteJson("/api/integrations/{$this->integration->id}/contracts/{$development->id}")->assertStatus(204);

        $this->assertSame([null, 'POST /api/gone'], [$step->fresh()->endpoint_id, $step->fresh()->detached_from]);
    }

    // -------------------------------------------------------------------------
    // Member removal goes through the same path
    // -------------------------------------------------------------------------

    public function test_removing_a_member_detaches_steps_bound_to_their_local_only_endpoints(): void
    {
        $member = User::factory()->create();
        $membership = ProjectMember::factory()->backend()->create(['project_id' => $this->project->id, 'user_id' => $member->id]);
        IntegrationUserToken::factory()->create(['project_integration_id' => $this->integration->id, 'user_id' => $member->id, 'token_hash' => hash('sha256', self::PERSONAL)]);
        $this->push($this->withGone(), token: self::PERSONAL)->assertStatus(200);
        $step = $this->stepBoundTo($this->endpoint('POST /api/gone'));

        $this->actingAs($this->owner)->deleteJson("/api/members/{$membership->id}")->assertStatus(204);

        $this->assertNull($this->endpoint('POST /api/gone'));
        $this->assertSame('POST /api/gone', $step->fresh()->detached_from);
    }

    // -------------------------------------------------------------------------
    // The detach note on a Workflow step (ADR 037 §6.4)
    // -------------------------------------------------------------------------

    private function detachedStep(): ScenarioStep
    {
        $this->push($this->withGone())->assertStatus(200);
        $step = $this->stepBoundTo($this->endpoint('POST /api/gone'));
        $this->push(['/api/kept' => $this->withGone()['/api/kept']])->assertStatus(200);

        return $step->fresh();
    }

    public function test_dismissing_the_note_records_who_and_when_and_keeps_the_marker(): void
    {
        $step = $this->detachedStep();
        $this->travelTo(now()->startOfSecond());

        $this->actingAs($this->owner)->postJson("/api/scenario-suites/{$step->scenario_suite_id}/steps/{$step->id}/dismiss-detached")
            ->assertStatus(200)
            ->assertJsonPath('data.steps.0.detached_from', 'POST /api/gone')
            ->assertJsonPath('data.steps.0.detached_dismissed_by_name', 'Olivia')
            ->assertJsonPath('data.steps.0.detached_dismissed_at', now()->toISOString());

        // One dismissal doesn't clear it for everyone, and the first one is kept.
        $qa = User::factory()->create(['name' => 'Quinn']);
        ProjectMember::factory()->qa()->create(['project_id' => $this->project->id, 'user_id' => $qa->id]);
        $this->travel(1)->minutes();
        $this->actingAs($qa)->postJson("/api/scenario-suites/{$step->scenario_suite_id}/steps/{$step->id}/dismiss-detached")
            ->assertStatus(200)
            ->assertJsonPath('data.steps.0.detached_dismissed_by_name', 'Olivia');
        $this->actingAs($qa)->getJson("/api/scenario-suites/{$step->scenario_suite_id}")
            ->assertJsonPath('data.steps.0.detached_from', 'POST /api/gone');
    }

    public function test_dismissing_requires_authentication(): void
    {
        $step = $this->detachedStep();

        $this->postJson("/api/scenario-suites/{$step->scenario_suite_id}/steps/{$step->id}/dismiss-detached")->assertStatus(401);
    }

    public function test_a_non_member_cannot_dismiss_and_a_step_of_another_workflow_is_not_found(): void
    {
        $step = $this->detachedStep();
        $stranger = User::factory()->create();
        $other = ScenarioSuite::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->owner->id]);

        $this->actingAs($stranger)->postJson("/api/scenario-suites/{$step->scenario_suite_id}/steps/{$step->id}/dismiss-detached")->assertStatus(404);
        $this->actingAs($this->owner)->postJson("/api/scenario-suites/{$other->id}/steps/{$step->id}/dismiss-detached")->assertStatus(404);
        $this->assertNull($step->fresh()->detached_dismissed_at);
    }

    public function test_a_step_that_is_not_detached_cannot_be_dismissed(): void
    {
        $this->push($this->withGone())->assertStatus(200);
        $step = $this->stepBoundTo($this->endpoint('POST /api/gone'));

        $this->actingAs($this->owner)->postJson("/api/scenario-suites/{$step->scenario_suite_id}/steps/{$step->id}/dismiss-detached")
            ->assertStatus(422)
            ->assertJsonValidationErrors('step');
    }

    public function test_saving_keeps_the_marker_until_the_step_is_bound_again(): void
    {
        $step = $this->detachedStep();
        $this->actingAs($this->owner)->postJson("/api/scenario-suites/{$step->scenario_suite_id}/steps/{$step->id}/dismiss-detached")->assertStatus(200);
        $payload = ['id' => $step->id, 'endpoint_id' => null, 'label' => 'Create', 'method' => 'POST', 'url' => '/api/gone', 'detached_from' => 'forged'];

        // Saved with the step's id: the server's marker and dismissal carry over, never the client's.
        $saved = $this->actingAs($this->owner)->putJson("/api/scenario-suites/{$step->scenario_suite_id}", ['steps' => [$payload]])
            ->assertStatus(200)
            ->assertJsonPath('data.steps.0.detached_from', 'POST /api/gone')
            ->assertJsonPath('data.steps.0.detached_dismissed_by_name', 'Olivia')
            ->json('data.steps.0.id');

        // A duplicate keeps it too.
        $this->actingAs($this->owner)->postJson("/api/scenario-suites/{$step->scenario_suite_id}/duplicate")
            ->assertStatus(201)
            ->assertJsonPath('data.steps.0.detached_from', 'POST /api/gone');

        // Bound to an endpoint again: all three are cleared.
        $kept = $this->endpoint('GET /api/kept');
        $this->actingAs($this->owner)->putJson("/api/scenario-suites/{$step->scenario_suite_id}", ['steps' => [[...$payload, 'id' => $saved, 'endpoint_id' => $kept->id]]])
            ->assertStatus(200)
            ->assertJsonPath('data.steps.0.detached_from', null)
            ->assertJsonPath('data.steps.0.detached_dismissed_by_name', null)
            ->assertJsonPath('data.steps.0.detached_dismissed_at', null);
    }

    // -------------------------------------------------------------------------
    // Login Token Automation
    // -------------------------------------------------------------------------

    public function test_picking_another_login_endpoint_clears_the_deleted_marker(): void
    {
        $this->push($this->withGone())->assertStatus(200);
        $login = app(AuthLoginService::class)->defaultLoginFor($this->project);
        $login->update(['login_endpoint_id' => $this->endpoint('POST /api/gone')->id]);
        $this->push(['/api/kept' => $this->withGone()['/api/kept']])->assertStatus(200);

        $login->refresh();
        $this->assertNull($login->login_endpoint_id);
        $this->assertSame('POST /api/gone', $login->login_endpoint_detached_from);
        // Changing something else keeps the warning.
        $this->actingAs($this->owner)->patchJson("/api/auth-logins/{$login->id}", ['token_path' => 'data.token'])
            ->assertOk()
            ->assertJsonPath('data.login_endpoint_detached_from', 'POST /api/gone');

        $this->actingAs($this->owner)->patchJson("/api/auth-logins/{$login->id}", ['login_endpoint_id' => $this->endpoint('GET /api/kept')->id])
            ->assertOk()
            ->assertJsonPath('data.login_endpoint_detached_from', null);
    }
}
