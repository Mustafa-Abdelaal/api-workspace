<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Field;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\RequestDTO;
use App\Models\Resource;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ResourceControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/resources
    // -------------------------------------------------------------------------

    public function test_index_returns_resources_for_owned_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        Resource::factory()->count(3)->create(['project_id' => $project->id]);

        $other = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $other->id]);
        Resource::factory()->count(2)->create(['project_id' => $otherProject->id]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/resources");

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data')
            ->assertJsonStructure([
                'data' => [['id', 'project_id', 'parent_id', 'name', 'description', 'created_at', 'updated_at']],
            ]);
    }

    public function test_index_returns_resources_newest_first(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $older = Resource::factory()->create(['project_id' => $project->id, 'created_at' => now()->subMinutes(5)]);
        $newer = Resource::factory()->create(['project_id' => $project->id, 'created_at' => now()]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/resources");

        $response->assertJsonPath('data.0.id', $newer->id)
            ->assertJsonPath('data.1.id', $older->id);
    }

    public function test_index_exposes_source_on_imported_resources_and_null_on_hand_made_ones(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $manual = Resource::factory()->create(['project_id' => $project->id, 'created_at' => now()->subMinutes(5)]);
        $imported = Resource::factory()->create(['project_id' => $project->id, 'created_at' => now(), 'source_key' => 'schema:UserResource']);

        $this->actingAs($user)->getJson("/api/projects/{$project->id}/resources")
            ->assertStatus(200)
            ->assertJsonPath('data.0.id', $imported->id)
            ->assertJsonPath('data.0.source', ['key' => 'schema:UserResource'])
            ->assertJsonPath('data.1.id', $manual->id)
            ->assertJsonPath('data.1.source', null);
    }

    public function test_index_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);

        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}/resources")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}/resources")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/resources
    // -------------------------------------------------------------------------

    public function test_store_creates_resource_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/resources", [
            'name' => 'UserResource',
            'description' => 'Represents a user response schema.',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.parent_id', null)
            ->assertJsonPath('data.name', 'UserResource')
            ->assertJsonPath('data.description', 'Represents a user response schema.')
            ->assertJsonStructure(['data' => ['id', 'project_id', 'parent_id', 'name', 'description', 'created_at', 'updated_at']]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('resources', [
            'project_id' => $project->id,
            'name' => 'UserResource',
            'description' => 'Represents a user response schema.',
        ]);
    }

    public function test_store_creates_child_resource_with_valid_parent(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $parent = Resource::factory()->create(['project_id' => $project->id, 'parent_id' => null]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/resources", [
            'name' => 'BuyerResource',
            'parent_id' => $parent->id,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.parent_id', $parent->id);

        $this->assertDatabaseHas('resources', ['name' => 'BuyerResource', 'parent_id' => $parent->id]);
    }

    public function test_store_rejects_parent_that_is_itself_a_child(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $grandparent = Resource::factory()->create(['project_id' => $project->id]);
        $parent = Resource::factory()->create(['project_id' => $project->id, 'parent_id' => $grandparent->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/resources", [
                'name' => 'SpecialBuyerResource',
                'parent_id' => $parent->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['parent_id']);
    }

    public function test_store_rejects_parent_from_different_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $otherProject = Project::factory()->create(['created_by' => $user->id]);
        $foreignParent = Resource::factory()->create(['project_id' => $otherProject->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/resources", [
                'name' => 'CrossProjectChild',
                'parent_id' => $foreignParent->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['parent_id']);
    }

    public function test_store_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/resources", ['name' => 'Hijack'])
            ->assertStatus(404);
    }

    public function test_store_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->postJson("/api/projects/{$project->id}/resources", [])->assertStatus(401);
    }

    public function test_store_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);

        $this->actingAs($qa)
            ->postJson("/api/projects/{$project->id}/resources", ['name' => 'Hack'])
            ->assertStatus(404);
    }

    public function test_store_rejects_missing_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/resources", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_store_rejects_name_exceeding_max_length(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/resources", ['name' => str_repeat('a', 256)])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    // -------------------------------------------------------------------------
    // GET /api/resources/{resource}
    // -------------------------------------------------------------------------

    public function test_show_returns_resource_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $parent = Resource::factory()->create(['project_id' => $project->id]);
        $resource = Resource::factory()->create([
            'project_id' => $project->id,
            'parent_id' => $parent->id,
            'name' => 'BuyerResource',
            'description' => null,
        ]);

        $response = $this->actingAs($user)->getJson("/api/resources/{$resource->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $resource->id)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.parent_id', $parent->id)
            ->assertJsonPath('data.name', 'BuyerResource')
            ->assertJsonPath('data.description', null);

        $this->assertNotNull($response->json('data.created_at'));
        $this->assertNotNull($response->json('data.updated_at'));
    }

    public function test_show_returns_404_for_another_users_resource(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/resources/{$resource->id}")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $resource = Resource::factory()->create();

        $this->getJson("/api/resources/{$resource->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PATCH /api/resources/{resource}
    // -------------------------------------------------------------------------

    public function test_update_modifies_resource_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id, 'name' => 'OldName', 'parent_id' => null]);

        $response = $this->actingAs($user)->patchJson("/api/resources/{$resource->id}", [
            'name' => 'NewName',
            'description' => 'Updated description.',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.name', 'NewName')
            ->assertJsonPath('data.description', 'Updated description.')
            ->assertJsonPath('data.parent_id', null);

        $this->assertDatabaseHas('resources', ['id' => $resource->id, 'name' => 'NewName']);
    }

    public function test_update_can_set_parent(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $parent = Resource::factory()->create(['project_id' => $project->id]);
        $child = Resource::factory()->create(['project_id' => $project->id, 'parent_id' => null]);

        $response = $this->actingAs($user)->patchJson("/api/resources/{$child->id}", [
            'parent_id' => $parent->id,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.parent_id', $parent->id);

        $this->assertDatabaseHas('resources', [
            'id' => $child->id,
            'parent_id' => $parent->id,
        ]);
    }

    public function test_update_rejects_self_as_parent(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->patchJson("/api/resources/{$resource->id}", ['parent_id' => $resource->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['parent_id']);
    }

    public function test_update_rejects_parent_assignment_when_resource_has_children(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $parent = Resource::factory()->create(['project_id' => $project->id]);
        $anotherParent = Resource::factory()->create(['project_id' => $project->id]);
        Resource::factory()->create(['project_id' => $project->id, 'parent_id' => $parent->id]);

        $this->actingAs($user)
            ->patchJson("/api/resources/{$parent->id}", ['parent_id' => $anotherParent->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['parent_id']);
    }

    public function test_update_returns_404_for_another_users_resource(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->patchJson("/api/resources/{$resource->id}", ['name' => 'Hijack'])
            ->assertStatus(404);
    }

    public function test_update_returns_404_for_frontend_role(): void
    {
        $owner = User::factory()->create();
        $frontend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->frontend()->create(['project_id' => $project->id, 'user_id' => $frontend->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($frontend)
            ->patchJson("/api/resources/{$resource->id}", ['name' => 'Hack'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $resource = Resource::factory()->create();

        $this->patchJson("/api/resources/{$resource->id}", [])->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/resources/{resource}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_resource_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/resources/{$resource->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('resources', ['id' => $resource->id]);
    }

    public function test_destroy_blocked_when_resource_has_children(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $parent = Resource::factory()->create(['project_id' => $project->id]);
        Resource::factory()->create(['project_id' => $project->id, 'parent_id' => $parent->id]);

        $this->actingAs($user)
            ->deleteJson("/api/resources/{$parent->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource']);

        $this->assertDatabaseHas('resources', ['id' => $parent->id]);
    }

    public function test_destroy_blocked_when_resource_referenced_by_endpoint(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        Endpoint::factory()->create(['project_id' => $project->id, 'resource_id' => $resource->id]);

        $this->actingAs($user)
            ->deleteJson("/api/resources/{$resource->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource']);

        $this->assertDatabaseHas('resources', ['id' => $resource->id]);
    }

    public function test_destroy_blocked_when_resource_nested_in_another_resources_field(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $nested = Resource::factory()->create(['project_id' => $project->id]);
        $parent = Resource::factory()->create(['project_id' => $project->id]);
        Field::factory()->create([
            'fieldable_id' => $parent->id,
            'fieldable_type' => Resource::class,
            'type' => 'object',
            'resource_id' => $nested->id,
        ]);

        $this->actingAs($user)
            ->deleteJson("/api/resources/{$nested->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource']);

        $this->assertDatabaseHas('resources', ['id' => $nested->id]);
    }

    public function test_destroy_returns_404_for_another_users_resource(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/resources/{$resource->id}")
            ->assertStatus(404);
    }

    public function test_destroy_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($qa)
            ->deleteJson("/api/resources/{$resource->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('resources', ['id' => $resource->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $resource = Resource::factory()->create();

        $this->deleteJson("/api/resources/{$resource->id}")->assertStatus(401);
    }

    public function test_destroy_cascades_from_project_deletion(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
        Resource::factory()->count(3)->create(['project_id' => $project->id]);

        $this->assertDatabaseCount('resources', 3);

        $project->delete();

        $this->assertDatabaseCount('resources', 0);
    }

    // -------------------------------------------------------------------------
    // GET /api/resources/{resource}/usages
    // -------------------------------------------------------------------------

    public function test_usages_returns_empty_lists_for_an_unused_resource(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/resources/{$resource->id}/usages")
            ->assertStatus(200)
            ->assertJson(['data' => ['children' => [], 'endpoints' => [], 'nested_in_fields' => []]]);
    }

    public function test_usages_lists_child_resources(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $parent = Resource::factory()->create(['project_id' => $project->id]);
        $child = Resource::factory()->create(['project_id' => $project->id, 'parent_id' => $parent->id, 'name' => 'ChildResource']);

        $response = $this->actingAs($user)->getJson("/api/resources/{$parent->id}/usages");

        $response->assertStatus(200)
            ->assertJsonPath('data.children.0.id', $child->id)
            ->assertJsonPath('data.children.0.name', 'ChildResource');
    }

    public function test_usages_lists_referencing_endpoints(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id, 'resource_id' => $resource->id, 'method' => 'GET', 'path' => '/users',
        ]);

        $response = $this->actingAs($user)->getJson("/api/resources/{$resource->id}/usages");

        $response->assertStatus(200)
            ->assertJsonPath('data.endpoints.0.id', $endpoint->id)
            ->assertJsonPath('data.endpoints.0.method', 'GET')
            ->assertJsonPath('data.endpoints.0.path', '/users');
    }

    public function test_usages_lists_the_resource_field_that_nests_it(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $nested = Resource::factory()->create(['project_id' => $project->id]);
        $parent = Resource::factory()->create(['project_id' => $project->id, 'name' => 'Product']);
        Field::factory()->create([
            'fieldable_id' => $parent->id,
            'fieldable_type' => Resource::class,
            'name' => 'units',
            'type' => 'array',
            'resource_id' => $nested->id,
        ]);

        $response = $this->actingAs($user)->getJson("/api/resources/{$nested->id}/usages");

        $response->assertStatus(200)
            ->assertJsonPath('data.nested_in_fields.0.field_name', 'units')
            ->assertJsonPath('data.nested_in_fields.0.parent_type', 'resource')
            ->assertJsonPath('data.nested_in_fields.0.parent_name', 'Product');
    }

    public function test_usages_lists_the_dto_field_that_nests_it(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $nested = Resource::factory()->create(['project_id' => $project->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'name' => 'Create Order']);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);
        Field::factory()->create([
            'fieldable_id' => $dto->id,
            'fieldable_type' => RequestDTO::class,
            'name' => 'items',
            'type' => 'array',
            'resource_id' => $nested->id,
        ]);

        $response = $this->actingAs($user)->getJson("/api/resources/{$nested->id}/usages");

        $response->assertStatus(200)
            ->assertJsonPath('data.nested_in_fields.0.field_name', 'items')
            ->assertJsonPath('data.nested_in_fields.0.parent_type', 'dto')
            ->assertJsonPath('data.nested_in_fields.0.parent_name', 'Create Order');
    }

    public function test_usages_returns_404_for_another_users_resource(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/resources/{$resource->id}/usages")
            ->assertStatus(404);
    }

    public function test_usages_requires_authentication(): void
    {
        $resource = Resource::factory()->create();

        $this->getJson("/api/resources/{$resource->id}/usages")->assertStatus(401);
    }
}
