<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Folder;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FolderControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/folders
    // -------------------------------------------------------------------------

    public function test_index_returns_folders_for_owned_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        Folder::factory()->count(3)->create(['project_id' => $project->id]);

        $other = User::factory()->create();
        $otherProject = $this->createOwnedProject($other);
        Folder::factory()->count(2)->create(['project_id' => $otherProject->id]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/folders");

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data')
            ->assertJsonStructure([
                'data' => [['id', 'project_id', 'parent_id', 'name', 'order', 'created_at', 'updated_at']],
            ]);
    }

    public function test_index_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);

        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}/folders")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}/folders")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/folders
    // -------------------------------------------------------------------------

    public function test_store_creates_root_folder_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/folders", [
            'name' => 'Authentication',
            'order' => 0,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.parent_id', null)
            ->assertJsonPath('data.name', 'Authentication')
            ->assertJsonPath('data.order', 0)
            ->assertJsonStructure(['data' => ['id', 'project_id', 'parent_id', 'name', 'order', 'created_at', 'updated_at']]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('folders', [
            'project_id' => $project->id,
            'parent_id' => null,
            'name' => 'Authentication',
        ]);
    }

    public function test_store_creates_sub_folder_under_root_folder(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $parent = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => null]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/folders", [
            'name' => 'OAuth',
            'parent_id' => $parent->id,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.parent_id', $parent->id)
            ->assertJsonPath('data.name', 'OAuth');

        $this->assertDatabaseHas('folders', [
            'project_id' => $project->id,
            'parent_id' => $parent->id,
            'name' => 'OAuth',
        ]);
    }

    public function test_store_allows_folder_depth_beyond_two_levels(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $root = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => null]);
        $sub = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => $root->id]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/folders", [
            'name' => 'Sub-sub-folder',
            'parent_id' => $sub->id,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.parent_id', $sub->id);

        $subSub = Folder::where('name', 'Sub-sub-folder')->firstOrFail();

        $deeper = $this->actingAs($user)->postJson("/api/projects/{$project->id}/folders", [
            'name' => 'Sub-sub-sub-folder',
            'parent_id' => $subSub->id,
        ]);

        $deeper->assertStatus(201)
            ->assertJsonPath('data.parent_id', $subSub->id);
    }

    public function test_store_rejects_parent_from_different_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $otherProject = $this->createOwnedProject($user);
        $otherFolder = Folder::factory()->create(['project_id' => $otherProject->id]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/folders", [
            'name' => 'Cross-project',
            'parent_id' => $otherFolder->id,
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['parent_id']);
    }

    public function test_store_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->postJson("/api/projects/{$project->id}/folders", ['name' => 'Test'])
            ->assertStatus(401);
    }

    public function test_store_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/folders", ['name' => 'Test'])
            ->assertStatus(404);
    }

    public function test_store_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);

        $this->actingAs($qa)
            ->postJson("/api/projects/{$project->id}/folders", ['name' => 'Hack'])
            ->assertStatus(404);
    }

    public function test_store_requires_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/folders", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    // -------------------------------------------------------------------------
    // GET /api/folders/{folder}
    // -------------------------------------------------------------------------

    public function test_show_returns_owned_folder(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $folder = Folder::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/folders/{$folder->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.id', $folder->id)
            ->assertJsonPath('data.project_id', $project->id);
    }

    public function test_show_returns_404_for_another_users_folder(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $folder = Folder::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/folders/{$folder->id}")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $folder = Folder::factory()->create();

        $this->getJson("/api/folders/{$folder->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/folders/{folder}
    // -------------------------------------------------------------------------

    public function test_update_renames_folder(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $folder = Folder::factory()->create(['project_id' => $project->id, 'name' => 'Old Name']);

        $response = $this->actingAs($user)
            ->putJson("/api/folders/{$folder->id}", ['name' => 'New Name']);

        $response->assertStatus(200)
            ->assertJsonPath('data.name', 'New Name');

        $this->assertDatabaseHas('folders', ['id' => $folder->id, 'name' => 'New Name']);
    }

    public function test_update_allows_reparenting_beyond_two_levels(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $root = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => null]);
        $sub = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => $root->id]);
        $target = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => null]);

        $this->actingAs($user)
            ->putJson("/api/folders/{$target->id}", ['parent_id' => $sub->id])
            ->assertStatus(200)
            ->assertJsonPath('data.parent_id', $sub->id);
    }

    public function test_update_rejects_folder_as_its_own_parent(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $folder = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => null]);

        $this->actingAs($user)
            ->putJson("/api/folders/{$folder->id}", ['parent_id' => $folder->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['parent_id']);
    }

    public function test_update_rejects_parent_that_is_own_descendant(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $root = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => null]);
        $sub = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => $root->id]);
        $subSub = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => $sub->id]);

        $this->actingAs($user)
            ->putJson("/api/folders/{$root->id}", ['parent_id' => $subSub->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['parent_id']);

        $this->assertDatabaseHas('folders', ['id' => $root->id, 'parent_id' => null]);
    }

    public function test_update_terminates_when_the_existing_folder_chain_already_contains_a_cycle(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $a = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => null]);
        $b = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => $a->id]);
        $target = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => null]);

        // Corrupt the stored chain into a cycle (a -> b -> a) without going through the
        // service, mimicking data written by a concurrent re-parent. The ancestor walk
        // must fail closed rather than loop forever and hold the request worker.
        Folder::withoutEvents(fn () => $a->forceFill(['parent_id' => $b->id])->saveQuietly());

        $this->actingAs($user)
            ->putJson("/api/folders/{$target->id}", ['parent_id' => $a->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['parent_id']);

        $this->assertDatabaseHas('folders', ['id' => $target->id, 'parent_id' => null]);
    }

    public function test_store_rejects_a_parent_already_at_the_max_depth(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $parentId = null;
        for ($i = 0; $i < 20; $i++) {
            $parentId = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => $parentId])->id;
        }

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/folders", ['name' => 'Too Deep', 'parent_id' => $parentId])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['parent_id']);
    }

    public function test_update_rejects_reparenting_into_a_chain_already_at_the_max_depth(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $parentId = null;
        for ($i = 0; $i < 20; $i++) {
            $parentId = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => $parentId])->id;
        }
        $target = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => null]);

        $this->actingAs($user)
            ->putJson("/api/folders/{$target->id}", ['parent_id' => $parentId])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['parent_id']);

        $this->assertDatabaseHas('folders', ['id' => $target->id, 'parent_id' => null]);
    }

    public function test_update_returns_404_for_another_users_folder(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $folder = Folder::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/folders/{$folder->id}", ['name' => 'Hack'])
            ->assertStatus(404);
    }

    public function test_update_returns_404_for_frontend_role(): void
    {
        $owner = User::factory()->create();
        $frontend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->frontend()->create(['project_id' => $project->id, 'user_id' => $frontend->id]);
        $folder = Folder::factory()->create(['project_id' => $project->id]);

        $this->actingAs($frontend)
            ->putJson("/api/folders/{$folder->id}", ['name' => 'Hack'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $folder = Folder::factory()->create();

        $this->putJson("/api/folders/{$folder->id}", ['name' => 'Test'])->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/folders/{folder}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_folder_and_returns_204(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $folder = Folder::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/folders/{$folder->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('folders', ['id' => $folder->id]);
    }

    public function test_destroy_cascades_child_folders_but_preserves_endpoints(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $parent = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => null]);
        $child = Folder::factory()->create(['project_id' => $project->id, 'parent_id' => $parent->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'folder_id' => $parent->id]);

        $this->actingAs($user)
            ->deleteJson("/api/folders/{$parent->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('folders', ['id' => $parent->id]);
        $this->assertDatabaseMissing('folders', ['id' => $child->id]);
        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id, 'folder_id' => null]);
    }

    public function test_destroy_returns_404_for_another_users_folder(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $folder = Folder::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/folders/{$folder->id}")
            ->assertStatus(404);
    }

    public function test_destroy_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $folder = Folder::factory()->create(['project_id' => $project->id]);

        $this->actingAs($qa)
            ->deleteJson("/api/folders/{$folder->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('folders', ['id' => $folder->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $folder = Folder::factory()->create();

        $this->deleteJson("/api/folders/{$folder->id}")->assertStatus(401);
    }
}
