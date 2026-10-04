<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Field;
use App\Models\ProjectMember;
use App\Models\Resource;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

// ADR 030: how an endpoint returns its Resource, and the keys it adds to that Resource.
class EndpointResponseShapeTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // response_shape / response_wrapped on the endpoint
    // -------------------------------------------------------------------------

    public function test_a_new_endpoint_defaults_to_a_wrapped_single_resource(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", ['method' => 'GET', 'path' => '/api/users', 'auth_type' => 'none'])
            ->assertStatus(201)
            ->assertJsonPath('data.response_shape', 'single')
            ->assertJsonPath('data.response_wrapped', true);
    }

    public function test_the_shape_and_the_wrapped_flag_are_set_on_create_and_update(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $id = $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", [
                'method' => 'GET',
                'path' => '/api/users',
                'auth_type' => 'none',
                'resource_id' => $resource->id,
                'response_shape' => 'paginated',
                'response_wrapped' => false,
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.response_shape', 'paginated')
            ->assertJsonPath('data.response_wrapped', false)
            ->json('data.id');
        $this->assertDatabaseHas('endpoints', ['id' => $id, 'response_shape' => 'paginated', 'response_wrapped' => 0]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$id}", ['response_shape' => 'list', 'response_wrapped' => true])
            ->assertStatus(200)
            ->assertJsonPath('data.response_shape', 'list')
            ->assertJsonPath('data.response_wrapped', true);
        $this->assertDatabaseHas('endpoints', ['id' => $id, 'response_shape' => 'list', 'response_wrapped' => 1]);

        // An update that doesn't mention them leaves them alone.
        $this->actingAs($user)->putJson("/api/endpoints/{$id}", ['name' => 'Users'])
            ->assertStatus(200)->assertJsonPath('data.response_shape', 'list');
    }

    public function test_an_unknown_shape_or_a_non_boolean_wrapped_flag_is_rejected(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->putJson("/api/endpoints/{$endpoint->id}", ['response_shape' => 'stream'])
            ->assertStatus(422)->assertJsonValidationErrors(['response_shape']);
        $this->actingAs($user)->putJson("/api/endpoints/{$endpoint->id}", ['response_wrapped' => 'maybe'])
            ->assertStatus(422)->assertJsonValidationErrors(['response_wrapped']);
    }

    public function test_a_duplicate_keeps_the_shape_and_copies_the_extra_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'response_shape' => 'list', 'response_wrapped' => false]);
        $endpoint->responseFields()->create(['name' => 'token', 'type' => 'string', 'required' => true, 'description' => 'Bearer token']);

        $copyId = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/duplicate")
            ->assertStatus(201)
            ->assertJsonPath('data.response_shape', 'list')
            ->assertJsonPath('data.response_wrapped', false)
            ->json('data.id');

        $copy = Endpoint::findOrFail($copyId);
        $this->assertSame(['token', 'string', true, 'Bearer token'], $copy->responseFields()->get()->map(fn (Field $f) => [$f->name, $f->type->value, $f->required, $f->description])->first());
        $this->assertSame(1, $endpoint->responseFields()->count(), 'the source keeps its own field');
    }

    public function test_deleting_an_endpoint_deletes_its_extra_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $endpoint->responseFields()->create(['name' => 'token', 'type' => 'string']);

        $this->actingAs($user)->deleteJson("/api/endpoints/{$endpoint->id}")->assertStatus(204);

        $this->assertDatabaseCount('fields', 0);
    }

    // -------------------------------------------------------------------------
    // GET|POST /api/endpoints/{endpoint}/response-fields
    // -------------------------------------------------------------------------

    public function test_index_lists_the_extra_fields_in_creation_order(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $first = $endpoint->responseFields()->create(['name' => 'token', 'type' => 'string']);
        $first->forceFill(['created_at' => now()->subMinute()])->save();
        $endpoint->responseFields()->create(['name' => 'expires_in', 'type' => 'integer']);
        Endpoint::factory()->create(['project_id' => $project->id])->responseFields()->create(['name' => 'other', 'type' => 'string']);

        $this->actingAs($user)->getJson("/api/endpoints/{$endpoint->id}/response-fields")
            ->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.name', 'token')
            ->assertJsonPath('data.0.fieldable_id', $endpoint->id)
            ->assertJsonPath('data.0.fieldable_type', 'endpoint')
            ->assertJsonPath('data.1.name', 'expires_in');
    }

    public function test_store_creates_an_extra_field_and_links_a_resource_of_the_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/response-fields", [
            'name' => 'user', 'type' => 'object', 'required' => true, 'resource_id' => $resource->id, 'description' => 'The signed-in user',
        ])->assertStatus(201)
            ->assertJsonPath('data.fieldable_type', 'endpoint')
            ->assertJsonPath('data.resource_id', $resource->id);

        $this->assertDatabaseHas('fields', ['fieldable_id' => $endpoint->id, 'fieldable_type' => Endpoint::class, 'name' => 'user', 'resource_id' => $resource->id]);
    }

    public function test_store_batch_creates_all_the_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/response-fields/batch", [
            'fields' => [['name' => 'token', 'type' => 'string'], ['name' => 'expires_in', 'type' => 'integer', 'nullable' => true]],
        ])->assertStatus(201)->assertJsonCount(2, 'data')->assertJsonPath('data.1.nullable', true);

        $this->assertSame(2, $endpoint->responseFields()->count());
    }

    public function test_the_response_field_routes_require_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->getJson("/api/endpoints/{$endpoint->id}/response-fields")->assertStatus(401);
        $this->postJson("/api/endpoints/{$endpoint->id}/response-fields", ['name' => 'a', 'type' => 'string'])->assertStatus(401);
        $this->postJson("/api/endpoints/{$endpoint->id}/response-fields/batch", ['fields' => [['name' => 'a', 'type' => 'string']]])->assertStatus(401);
    }

    public function test_the_response_field_routes_return_404_for_another_users_endpoint(): void
    {
        $owner = User::factory()->create();
        $stranger = User::factory()->create();
        $endpoint = Endpoint::factory()->create(['project_id' => $this->createOwnedProject($owner)->id]);
        $field = $endpoint->responseFields()->create(['name' => 'token', 'type' => 'string']);

        $this->actingAs($stranger)->getJson("/api/endpoints/{$endpoint->id}/response-fields")->assertStatus(404);
        $this->actingAs($stranger)->postJson("/api/endpoints/{$endpoint->id}/response-fields", ['name' => 'a', 'type' => 'string'])->assertStatus(404);
        $this->actingAs($stranger)->postJson("/api/endpoints/{$endpoint->id}/response-fields/batch", ['fields' => [['name' => 'a', 'type' => 'string']]])->assertStatus(404);
        $this->actingAs($stranger)->getJson("/api/fields/{$field->id}")->assertStatus(404);
        $this->actingAs($stranger)->putJson("/api/fields/{$field->id}", ['name' => 'x', 'type' => 'string'])->assertStatus(404);
        $this->actingAs($stranger)->deleteJson("/api/fields/{$field->id}")->assertStatus(404);
        $this->assertSame(1, $endpoint->responseFields()->count());
    }

    public function test_a_member_without_edit_rights_cannot_write_and_a_viewer_can_read(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $field = $endpoint->responseFields()->create(['name' => 'token', 'type' => 'string']);

        $this->actingAs($qa)->getJson("/api/endpoints/{$endpoint->id}/response-fields")->assertStatus(200)->assertJsonCount(1, 'data');
        $this->actingAs($qa)->postJson("/api/endpoints/{$endpoint->id}/response-fields", ['name' => 'a', 'type' => 'string'])->assertStatus(404);
        $this->actingAs($qa)->putJson("/api/fields/{$field->id}", ['name' => 'x', 'type' => 'string'])->assertStatus(404);
        $this->actingAs($qa)->deleteJson("/api/fields/{$field->id}")->assertStatus(404);
        $this->assertSame('token', $field->fresh()->name);
    }

    public function test_store_validates_the_field_and_the_resource_link(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $foreign = Resource::factory()->create(['project_id' => $this->createOwnedProject($user)->id]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/response-fields", ['type' => 'string'])
            ->assertStatus(422)->assertJsonValidationErrors(['name']);
        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/response-fields", ['name' => 'a', 'type' => 'nope'])
            ->assertStatus(422)->assertJsonValidationErrors(['type']);
        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/response-fields", ['name' => 'a', 'type' => 'object', 'resource_id' => $foreign->id])
            ->assertStatus(422)->assertJsonValidationErrors(['resource_id']);
        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/response-fields/batch", ['fields' => [['name' => 'a', 'type' => 'object', 'resource_id' => $foreign->id]]])
            ->assertStatus(422)->assertJsonValidationErrors(['resource_id']);
        $this->assertSame(0, $endpoint->responseFields()->count());
    }

    public function test_an_extra_field_is_read_edited_and_deleted_through_the_field_routes(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $field = $endpoint->responseFields()->create(['name' => 'token', 'type' => 'string']);
        $foreign = Resource::factory()->create(['project_id' => $this->createOwnedProject($user)->id]);

        $this->actingAs($user)->getJson("/api/fields/{$field->id}")
            ->assertStatus(200)->assertJsonPath('data.fieldable_type', 'endpoint');
        $this->actingAs($user)->putJson("/api/fields/{$field->id}", ['name' => 'access_token', 'type' => 'string', 'required' => true])
            ->assertStatus(200)->assertJsonPath('data.name', 'access_token');
        $this->actingAs($user)->putJson("/api/fields/{$field->id}", ['name' => 'access_token', 'type' => 'object', 'resource_id' => $foreign->id])
            ->assertStatus(422)->assertJsonValidationErrors(['resource_id']);
        $this->actingAs($user)->deleteJson("/api/fields/{$field->id}")->assertStatus(204);

        $this->assertDatabaseCount('fields', 0);
    }

    // -------------------------------------------------------------------------
    // Resource usages and deletion
    // -------------------------------------------------------------------------

    public function test_a_resource_an_extra_field_links_shows_up_in_its_usages_and_cannot_be_deleted(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'name' => 'Login']);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $endpoint->responseFields()->create(['name' => 'user', 'type' => 'object', 'resource_id' => $resource->id]);

        $this->actingAs($user)->getJson("/api/resources/{$resource->id}/usages")
            ->assertStatus(200)
            ->assertJsonPath('data.nested_in_fields.0', ['field_name' => 'user', 'parent_type' => 'endpoint', 'parent_id' => $endpoint->id, 'parent_name' => 'Login']);

        $this->actingAs($user)->deleteJson("/api/resources/{$resource->id}")->assertStatus(422);
        $this->assertDatabaseHas('resources', ['id' => $resource->id]);
    }
}
