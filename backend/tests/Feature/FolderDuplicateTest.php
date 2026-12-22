<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Folder;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FolderDuplicateTest extends TestCase
{
    use RefreshDatabase;

    public function test_duplicate_copies_nested_folders_endpoints_and_response_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $folder = Folder::factory()->create(['project_id' => $project->id, 'name' => 'Users', 'order' => 0, 'generated' => true]);
        $child = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => $folder->id, 'name' => 'Admin', 'order' => 3]);
        Endpoint::factory()->create(['project_id' => $project->id, 'folder_id' => $folder->id, 'name' => 'List', 'order' => 2]);
        $nested = Endpoint::factory()->create([
            'project_id' => $project->id,
            'folder_id' => $child->id,
            'name' => 'Ban',
            'source_key' => 'POST /ban',
            'source_hash' => 'abc',
            'query_param_docs' => [['key' => 'reason', 'type' => 'string', 'required' => true]],
            'path_param_docs' => [['key' => 'user', 'type' => 'integer']],
        ]);
        $nested->responseFields()->create(['name' => 'banned_at', 'type' => 'string']);

        $response = $this->actingAs($user)->postJson("/api/folders/{$folder->id}/duplicate");

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'Users (copy)')
            ->assertJsonPath('data.parent_id', null);
        $copyId = $response->json('data.id');
        $this->assertDatabaseHas('folders', ['id' => $copyId, 'generated' => false]);
        $this->assertDatabaseHas('endpoints', ['folder_id' => $copyId, 'name' => 'List', 'order' => 2]);

        $childCopy = Folder::query()->where('parent_id', $copyId)->sole();
        $this->assertSame(['Admin', 3], [$childCopy->name, $childCopy->order]);
        $nestedCopy = Endpoint::query()->where('folder_id', $childCopy->id)->sole();
        $this->assertSame('Ban', $nestedCopy->name);
        $this->assertNull($nestedCopy->source_key);
        $this->assertNull($nestedCopy->source_hash);
        $this->assertEquals($nested->query_param_docs, $nestedCopy->query_param_docs);
        $this->assertEquals($nested->path_param_docs, $nestedCopy->path_param_docs);
        $this->assertSame(['banned_at'], $nestedCopy->responseFields()->pluck('name')->all());
        $this->assertDatabaseCount('folders', 4);
        $this->assertDatabaseCount('endpoints', 4);
    }

    public function test_duplicate_places_the_copy_right_after_the_original(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $make = fn (string $name, int $order) => Folder::factory()->create(['project_id' => $project->id, 'name' => $name, 'order' => $order]);
        $make('A', 0);
        $source = $make('B', 1);
        $make('C', 2);

        $this->actingAs($user)->postJson("/api/folders/{$source->id}/duplicate")->assertStatus(201);

        $this->assertSame(['A', 'B', 'B (copy)', 'C'], $project->folders()->orderBy('order')->pluck('name')->all());
    }

    public function test_duplicate_places_the_copy_before_a_later_sibling_with_the_same_order(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $make = fn (string $name) => Folder::factory()->create(['project_id' => $project->id, 'name' => $name, 'order' => 0]);
        $source = $make('A');
        $this->travel(1)->seconds();
        $make('B');

        $this->actingAs($user)->postJson("/api/folders/{$source->id}/duplicate")->assertStatus(201);

        $this->assertSame(['A', 'A (copy)', 'B'], $project->folders()->orderBy('order')->pluck('name')->all());
    }

    public function test_duplicate_skips_local_only_endpoints_including_the_callers_own(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $folder = Folder::factory()->create(['project_id' => $project->id]);
        Endpoint::factory()->create(['project_id' => $project->id, 'folder_id' => $folder->id, 'local_owner_id' => $user->id]);

        $copyId = $this->actingAs($user)->postJson("/api/folders/{$folder->id}/duplicate")
            ->assertStatus(201)
            ->json('data.id');

        $this->assertDatabaseMissing('endpoints', ['folder_id' => $copyId]);
        $this->assertDatabaseCount('endpoints', 1);
    }

    public function test_duplicate_requires_authentication(): void
    {
        $folder = Folder::factory()->create(['project_id' => Project::factory()->create()->id]);

        $this->postJson("/api/folders/{$folder->id}/duplicate")->assertStatus(401);
    }

    public function test_duplicate_returns_404_for_another_users_folder(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $folder = Folder::factory()->create(['project_id' => $this->createOwnedProject($other)->id]);

        $this->actingAs($user)->postJson("/api/folders/{$folder->id}/duplicate")->assertStatus(404);

        $this->assertDatabaseCount('folders', 1);
    }

    public function test_duplicate_returns_404_for_a_non_editor(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $folder = Folder::factory()->create(['project_id' => $project->id]);

        $this->actingAs($qa)->postJson("/api/folders/{$folder->id}/duplicate")->assertStatus(404);

        $this->assertDatabaseCount('folders', 1);
    }
}
