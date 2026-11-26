<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Folder;
use App\Models\IntegrationContract;
use App\Models\IntegrationUserToken;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** A shared push counts the endpoints of every other shared environment's stored contract when it
 *  decides folders, so a shared endpoint doesn't flip between a folder and its parent from one
 *  deploy's push to the next (UX-sync-folder-counts-across-environments). A personal push and the
 *  manual file import count only their own document (ADR 037). */
class SyncFolderCountsTest extends TestCase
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
            ],
        ], ['Authorization' => 'Bearer '.$token]);
    }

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

    private function endpoint(string $key): ?Endpoint
    {
        return Endpoint::where('project_id', $this->project->id)->where('source_key', $key)->first();
    }

    public function test_a_shared_endpoint_keeps_its_folder_while_another_environment_still_has_its_sibling(): void
    {
        $this->push($this->tagged(['s1' => 'Shared', 's2' => 'Shared']), ['environment' => 'production'])->assertStatus(200);
        $shared = $this->folderNamed('Shared');
        $this->assertSame([$shared->id, $shared->id], [$this->endpoint('GET /api/s1')->folder_id, $this->endpoint('GET /api/s2')->folder_id]);

        // Staging documents only `s1` under `Shared`; production still has `s2` there, so `s1` stays.
        $this->push($this->tagged(['s1' => 'Shared']), ['environment' => 'staging'])->assertStatus(200);

        $this->assertModelExists($shared);
        $this->assertSame($shared->id, $this->endpoint('GET /api/s1')->folder_id);
    }

    public function test_the_stored_contract_records_each_endpoint_folder_before_collapse(): void
    {
        $this->push($this->tagged(['solo' => 'Solo']))->assertStatus(200);

        $contract = IntegrationContract::firstOrFail()->contract;
        $this->assertSame(['Solo'], $contract['endpoints']['GET /api/solo']['folder']);
        $this->assertNull($this->endpoint('GET /api/solo')->folder_id, 'a single endpoint collapses to the root');
    }

    public function test_the_folder_key_does_not_change_compare_hash(): void
    {
        $this->push($this->tagged(['s1' => 'A']))->assertStatus(200);
        $compareHash = IntegrationContract::firstOrFail()->contract['endpoints']['GET /api/s1']['compare_hash'];

        $this->push($this->tagged(['s1' => 'B']))->assertStatus(200);

        $stored = IntegrationContract::firstOrFail()->contract['endpoints']['GET /api/s1'];
        $this->assertSame($compareHash, $stored['compare_hash']);
        $this->assertSame(['B'], $stored['folder']);
    }

    public function test_a_source_s_own_previous_contract_is_not_counted(): void
    {
        $this->push($this->tagged(['s1' => 'Shared', 's2' => 'Shared']), ['environment' => 'production'])->assertStatus(200);
        $shared = $this->folderNamed('Shared');

        // Production's own previous contract still holds `s2` under `Shared`, but it is not counted:
        // `s2` is dropped from the document and deleted, so `s1` collapses to the root. Were the old
        // contract counted, `s2`'s path would survive and `s1` would stay in `Shared`.
        $this->push($this->tagged(['s1' => 'Shared']), ['environment' => 'production'])->assertStatus(200);

        $this->assertNull($this->endpoint('GET /api/s1')->folder_id);
        $this->assertNull($this->endpoint('GET /api/s2'), 'the dropped sibling is deleted');
        $this->assertModelMissing($shared);
    }

    public function test_a_manual_push_s_own_previous_contract_is_not_counted(): void
    {
        // The Manual push (no environment named) is its own source; its old contract is not counted either.
        $this->push($this->tagged(['s1' => 'Shared', 's2' => 'Shared']))->assertStatus(200);
        $shared = $this->folderNamed('Shared');

        $this->push($this->tagged(['s1' => 'Shared']))->assertStatus(200);

        $this->assertNull($this->endpoint('GET /api/s1')->folder_id);
        $this->assertNull($this->endpoint('GET /api/s2'), 'the dropped sibling is deleted');
        $this->assertModelMissing($shared);
    }

    public function test_a_personal_push_counts_only_its_own_document(): void
    {
        $member = User::factory()->create();
        ProjectMember::factory()->backend()->create(['project_id' => $this->project->id, 'user_id' => $member->id]);
        IntegrationUserToken::factory()->create(['project_integration_id' => $this->integration->id, 'user_id' => $member->id, 'token_hash' => hash('sha256', self::PERSONAL)]);
        $this->push($this->tagged(['s1' => 'Shared', 's2' => 'Shared']), ['environment' => 'production'])->assertStatus(200);
        $shared = $this->folderNamed('Shared');

        // The member's own document has one `Shared` endpoint; production's contract is not counted.
        $this->push($this->tagged(['l1' => 'Shared']), token: self::PERSONAL)->assertStatus(200);

        $l1 = $this->endpoint('GET /api/l1');
        $this->assertNull($l1->folder_id);
        $this->assertNotNull($l1->local_owner_id);
        $this->assertModelExists($shared);
        $this->assertSame($shared->id, $this->endpoint('GET /api/s1')->folder_id);
    }
}
