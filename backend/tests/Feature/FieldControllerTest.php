<?php

namespace Tests\Feature;

use App\Enums\FieldType;
use App\Models\Endpoint;
use App\Models\Field;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\RequestDTO;
use App\Models\Resource;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FieldControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/dtos/{dto}/fields
    // -------------------------------------------------------------------------

    public function test_index_for_dto_returns_fields_in_ascending_order(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $first = Field::factory()->create([
            'fieldable_id' => $dto->id,
            'fieldable_type' => RequestDTO::class,
            'name' => 'email',
            'type' => FieldType::String->value,
            'required' => true,
            'nullable' => false,
            'default_value' => null,
            'example' => 'user@example.com',
            'enum_values' => null,
            'created_at' => now()->subMinutes(5),
        ]);
        $second = Field::factory()->create([
            'fieldable_id' => $dto->id,
            'fieldable_type' => RequestDTO::class,
            'name' => 'password',
            'type' => FieldType::String->value,
            'created_at' => now(),
        ]);

        $response = $this->actingAs($user)->getJson("/api/dtos/{$dto->id}/fields");

        $response->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.id', $first->id)
            ->assertJsonPath('data.0.fieldable_id', $dto->id)
            ->assertJsonPath('data.0.fieldable_type', 'dto')
            ->assertJsonPath('data.0.name', 'email')
            ->assertJsonPath('data.0.type', 'string')
            ->assertJsonPath('data.0.required', true)
            ->assertJsonPath('data.0.nullable', false)
            ->assertJsonPath('data.0.default_value', null)
            ->assertJsonPath('data.0.example', 'user@example.com')
            ->assertJsonPath('data.0.enum_values', null)
            ->assertJsonPath('data.1.id', $second->id)
            ->assertJsonStructure(['data' => [['id', 'fieldable_id', 'fieldable_type', 'name', 'type', 'required', 'nullable', 'default_value', 'example', 'enum_values', 'resource_id', 'created_at', 'updated_at']]]);
    }

    public function test_index_for_dto_returns_empty_collection_when_no_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->getJson("/api/dtos/{$dto->id}/fields")
            ->assertStatus(200)
            ->assertJsonCount(0, 'data');
    }

    public function test_index_for_dto_returns_404_for_another_users_dto(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->getJson("/api/dtos/{$dto->id}/fields")
            ->assertStatus(404);
    }

    public function test_index_for_dto_requires_authentication(): void
    {
        $project = Project::factory()->create();
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->getJson("/api/dtos/{$dto->id}/fields")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // GET /api/resources/{resource}/fields
    // -------------------------------------------------------------------------

    public function test_index_for_resource_returns_fields_in_ascending_order(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $first = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
            'name' => 'status',
            'type' => FieldType::Enum->value,
            'required' => true,
            'nullable' => false,
            'default_value' => 'active',
            'example' => null,
            'enum_values' => ['active', 'inactive'],
            'created_at' => now()->subMinutes(5),
        ]);
        $second = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
            'name' => 'score',
            'type' => FieldType::Number->value,
            'created_at' => now(),
        ]);

        $response = $this->actingAs($user)->getJson("/api/resources/{$resource->id}/fields");

        $response->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.id', $first->id)
            ->assertJsonPath('data.0.fieldable_id', $resource->id)
            ->assertJsonPath('data.0.fieldable_type', 'resource')
            ->assertJsonPath('data.0.name', 'status')
            ->assertJsonPath('data.0.type', 'enum')
            ->assertJsonPath('data.0.required', true)
            ->assertJsonPath('data.0.nullable', false)
            ->assertJsonPath('data.0.default_value', 'active')
            ->assertJsonPath('data.0.example', null)
            ->assertJsonPath('data.0.enum_values', ['active', 'inactive'])
            ->assertJsonPath('data.1.id', $second->id)
            ->assertJsonStructure(['data' => [['id', 'fieldable_id', 'fieldable_type', 'name', 'type', 'required', 'nullable', 'default_value', 'example', 'enum_values', 'resource_id', 'created_at', 'updated_at']]]);
    }

    public function test_index_for_resource_returns_empty_collection_when_no_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/resources/{$resource->id}/fields")
            ->assertStatus(200)
            ->assertJsonCount(0, 'data');
    }

    public function test_index_for_resource_returns_404_for_another_users_resource(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/resources/{$resource->id}/fields")
            ->assertStatus(404);
    }

    public function test_index_for_resource_requires_authentication(): void
    {
        $resource = Resource::factory()->create();

        $this->getJson("/api/resources/{$resource->id}/fields")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/dtos/{dto}/fields
    // -------------------------------------------------------------------------

    public function test_store_for_dto_creates_field_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $response = $this->actingAs($user)->postJson("/api/dtos/{$dto->id}/fields", [
            'name' => 'email',
            'type' => 'string',
            'required' => true,
            'nullable' => false,
            'example' => 'user@example.com',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'email')
            ->assertJsonPath('data.type', 'string')
            ->assertJsonPath('data.required', true)
            ->assertJsonPath('data.nullable', false)
            ->assertJsonPath('data.example', 'user@example.com')
            ->assertJsonPath('data.fieldable_id', $dto->id)
            ->assertJsonPath('data.fieldable_type', 'dto')
            ->assertJsonPath('data.resource_id', null)
            ->assertJsonStructure(['data' => [
                'id', 'fieldable_id', 'fieldable_type', 'name', 'type',
                'required', 'nullable', 'default_value', 'example', 'enum_values',
                'resource_id', 'created_at', 'updated_at',
            ]]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('fields', ['name' => 'email', 'fieldable_id' => $dto->id]);
    }

    public function test_store_for_dto_creates_enum_field_with_values(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $response = $this->actingAs($user)->postJson("/api/dtos/{$dto->id}/fields", [
            'name' => 'status',
            'type' => 'enum',
            'required' => true,
            'enum_values' => ['active', 'inactive', 'pending'],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.type', 'enum')
            ->assertJsonPath('data.enum_values', ['active', 'inactive', 'pending']);
    }

    public function test_store_for_dto_persists_default_value(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $response = $this->actingAs($user)->postJson("/api/dtos/{$dto->id}/fields", [
            'name' => 'role',
            'type' => 'string',
            'required' => false,
            'default_value' => 'viewer',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.default_value', 'viewer')
            ->assertJsonPath('data.required', false);

        $this->assertDatabaseHas('fields', ['fieldable_id' => $dto->id, 'default_value' => 'viewer']);
    }

    public function test_store_for_dto_persists_description(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)->postJson("/api/dtos/{$dto->id}/fields", [
            'name' => 'born_on',
            'type' => 'string',
            'description' => 'format: date',
        ])->assertStatus(201)->assertJsonPath('data.description', 'format: date');

        $this->assertDatabaseHas('fields', ['fieldable_id' => $dto->id, 'description' => 'format: date']);
    }

    public function test_store_for_dto_rejects_a_description_over_10000_characters(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)->postJson("/api/dtos/{$dto->id}/fields", [
            'name' => 'notes',
            'type' => 'string',
            'description' => str_repeat('a', 10001),
        ])->assertStatus(422)->assertJsonValidationErrors(['description']);
    }

    public function test_store_for_dto_returns_404_for_another_users_dto(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->postJson("/api/dtos/{$dto->id}/fields", ['name' => 'hijack', 'type' => 'string'])
            ->assertStatus(404);
    }

    public function test_store_for_dto_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($qa)
            ->postJson("/api/dtos/{$dto->id}/fields", ['name' => 'hack', 'type' => 'string'])
            ->assertStatus(404);
    }

    public function test_store_for_dto_requires_authentication(): void
    {
        $project = Project::factory()->create();
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->postJson("/api/dtos/{$dto->id}/fields", [])->assertStatus(401);
    }

    public function test_store_for_dto_rejects_missing_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->postJson("/api/dtos/{$dto->id}/fields", ['type' => 'string'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_store_for_dto_rejects_invalid_type(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->postJson("/api/dtos/{$dto->id}/fields", ['name' => 'foo', 'type' => 'invalid_type'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['type']);
    }

    public function test_store_for_dto_rejects_missing_type(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->postJson("/api/dtos/{$dto->id}/fields", ['name' => 'email'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['type']);
    }

    // -------------------------------------------------------------------------
    // POST /api/resources/{resource}/fields
    // -------------------------------------------------------------------------

    public function test_store_for_resource_creates_field_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/resources/{$resource->id}/fields", [
            'name' => 'score',
            'type' => 'number',
            'required' => true,
            'nullable' => false,
            'example' => '9.5',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'score')
            ->assertJsonPath('data.type', 'number')
            ->assertJsonPath('data.required', true)
            ->assertJsonPath('data.nullable', false)
            ->assertJsonPath('data.example', '9.5')
            ->assertJsonPath('data.default_value', null)
            ->assertJsonPath('data.enum_values', null)
            ->assertJsonPath('data.fieldable_id', $resource->id)
            ->assertJsonPath('data.fieldable_type', 'resource')
            ->assertJsonPath('data.resource_id', null)
            ->assertJsonStructure(['data' => [
                'id', 'fieldable_id', 'fieldable_type', 'name', 'type',
                'required', 'nullable', 'default_value', 'example', 'enum_values',
                'resource_id', 'created_at', 'updated_at',
            ]]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('fields', ['name' => 'score', 'fieldable_id' => $resource->id]);
    }

    public function test_store_for_resource_returns_404_for_another_users_resource(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields", ['name' => 'hijack', 'type' => 'string'])
            ->assertStatus(404);
    }

    public function test_store_for_resource_returns_404_for_frontend_role(): void
    {
        $owner = User::factory()->create();
        $frontend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->frontend()->create(['project_id' => $project->id, 'user_id' => $frontend->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($frontend)
            ->postJson("/api/resources/{$resource->id}/fields", ['name' => 'hack', 'type' => 'string'])
            ->assertStatus(404);
    }

    public function test_store_for_resource_requires_authentication(): void
    {
        $resource = Resource::factory()->create();

        $this->postJson("/api/resources/{$resource->id}/fields", [])->assertStatus(401);
    }

    public function test_store_for_resource_rejects_invalid_type(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields", ['name' => 'foo', 'type' => 'invalid_type'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['type']);
    }

    public function test_store_for_resource_rejects_missing_type(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields", ['name' => 'score'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['type']);
    }

    public function test_store_for_resource_rejects_missing_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields", ['type' => 'integer'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    // -------------------------------------------------------------------------
    // POST /api/resources/{resource}/fields — resource_id (nested resource link)
    // -------------------------------------------------------------------------

    public function test_store_for_resource_persists_resource_id_link(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $linked = Resource::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/resources/{$resource->id}/fields", [
            'name' => 'user',
            'type' => 'object',
            'resource_id' => $linked->id,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.type', 'object')
            ->assertJsonPath('data.resource_id', $linked->id);

        $this->assertDatabaseHas('fields', ['name' => 'user', 'resource_id' => $linked->id]);
    }

    public function test_store_for_resource_rejects_self_referencing_resource_id(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields", [
                'name' => 'self',
                'type' => 'object',
                'resource_id' => $resource->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource_id']);

        $this->assertDatabaseCount('fields', 0);
    }

    public function test_store_for_resource_rejects_resource_id_from_another_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $otherProject = Project::factory()->create();
        $foreignResource = Resource::factory()->create(['project_id' => $otherProject->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields", [
                'name' => 'foreign',
                'type' => 'object',
                'resource_id' => $foreignResource->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource_id']);

        $this->assertDatabaseCount('fields', 0);
    }

    public function test_store_for_resource_rejects_nonexistent_resource_id(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields", [
                'name' => 'ghost',
                'type' => 'object',
                'resource_id' => 'not-a-real-id',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource_id']);
    }

    // -------------------------------------------------------------------------
    // GET /api/fields/{field}
    // -------------------------------------------------------------------------

    public function test_show_returns_dto_field_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $dto->id,
            'fieldable_type' => RequestDTO::class,
            'name' => 'username',
            'type' => FieldType::String->value,
            'required' => true,
            'nullable' => false,
            'default_value' => null,
            'example' => 'johndoe',
            'enum_values' => null,
        ]);

        $response = $this->actingAs($user)->getJson("/api/fields/{$field->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $field->id)
            ->assertJsonPath('data.name', 'username')
            ->assertJsonPath('data.type', 'string')
            ->assertJsonPath('data.required', true)
            ->assertJsonPath('data.example', 'johndoe');
    }

    public function test_show_returns_resource_field_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
            'name' => 'created_at',
            'type' => FieldType::String->value,
            'required' => false,
            'nullable' => true,
            'default_value' => null,
            'example' => '2024-01-01T00:00:00Z',
            'enum_values' => null,
        ]);

        $response = $this->actingAs($user)->getJson("/api/fields/{$field->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $field->id)
            ->assertJsonPath('data.fieldable_id', $resource->id)
            ->assertJsonPath('data.fieldable_type', 'resource')
            ->assertJsonPath('data.name', 'created_at')
            ->assertJsonPath('data.type', 'string')
            ->assertJsonPath('data.required', false)
            ->assertJsonPath('data.nullable', true)
            ->assertJsonPath('data.default_value', null)
            ->assertJsonPath('data.example', '2024-01-01T00:00:00Z')
            ->assertJsonPath('data.enum_values', null);

        $this->assertNotNull($response->json('data.created_at'));
        $this->assertNotNull($response->json('data.updated_at'));
    }

    public function test_show_returns_404_for_another_users_field(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
        ]);

        $this->actingAs($user)
            ->getJson("/api/fields/{$field->id}")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $resource = Resource::factory()->create();
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
        ]);

        $this->getJson("/api/fields/{$field->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/fields/{field}
    // -------------------------------------------------------------------------

    public function test_update_modifies_field_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
            'name' => 'old_name',
            'type' => FieldType::String->value,
            'required' => false,
        ]);

        $response = $this->actingAs($user)->putJson("/api/fields/{$field->id}", [
            'name' => 'new_name',
            'required' => true,
            'example' => 'sample',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.name', 'new_name')
            ->assertJsonPath('data.required', true)
            ->assertJsonPath('data.example', 'sample');

        $this->assertDatabaseHas('fields', ['id' => $field->id, 'name' => 'new_name']);
    }

    public function test_update_edits_and_clears_an_imported_description(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
            'name' => 'email',
            'type' => FieldType::String->value,
            'description' => 'format: email · max 255',
        ]);

        $this->actingAs($user)->getJson("/api/fields/{$field->id}")
            ->assertStatus(200)->assertJsonPath('data.description', 'format: email · max 255');

        $this->actingAs($user)->putJson("/api/fields/{$field->id}", ['description' => 'Where receipts go'])
            ->assertStatus(200)->assertJsonPath('data.description', 'Where receipts go');
        $this->assertSame('Where receipts go', $field->fresh()->description);

        $this->actingAs($user)->putJson("/api/fields/{$field->id}", ['name' => 'contact_email'])
            ->assertStatus(200)->assertJsonPath('data.description', 'Where receipts go');

        $this->actingAs($user)->putJson("/api/fields/{$field->id}", ['description' => null])
            ->assertStatus(200)->assertJsonPath('data.description', null);
        $this->assertNull($field->fresh()->description);
    }

    public function test_update_modifies_dto_owned_field_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $dto->id,
            'fieldable_type' => RequestDTO::class,
            'name' => 'password',
            'type' => FieldType::String->value,
            'required' => true,
        ]);

        $response = $this->actingAs($user)->putJson("/api/fields/{$field->id}", [
            'nullable' => true,
            'example' => 'secret123',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.nullable', true)
            ->assertJsonPath('data.example', 'secret123');

        $this->assertDatabaseHas('fields', ['id' => $field->id, 'nullable' => true]);
    }

    public function test_update_persists_resource_id_link(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $linked = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
            'type' => FieldType::ObjectType->value,
        ]);

        $response = $this->actingAs($user)->putJson("/api/fields/{$field->id}", [
            'resource_id' => $linked->id,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.resource_id', $linked->id);

        $this->assertDatabaseHas('fields', ['id' => $field->id, 'resource_id' => $linked->id]);
    }

    public function test_update_rejects_self_referencing_resource_id(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
            'type' => FieldType::ObjectType->value,
        ]);

        $this->actingAs($user)
            ->putJson("/api/fields/{$field->id}", ['resource_id' => $resource->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource_id']);
    }

    public function test_update_rejects_resource_id_from_another_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $otherProject = Project::factory()->create();
        $foreignResource = Resource::factory()->create(['project_id' => $otherProject->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
            'type' => FieldType::ObjectType->value,
        ]);

        $this->actingAs($user)
            ->putJson("/api/fields/{$field->id}", ['resource_id' => $foreignResource->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource_id']);
    }

    public function test_update_rejects_empty_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
        ]);

        $this->actingAs($user)
            ->putJson("/api/fields/{$field->id}", ['name' => ''])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_update_rejects_invalid_type(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
        ]);

        $this->actingAs($user)
            ->putJson("/api/fields/{$field->id}", ['type' => 'not_a_type'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['type']);
    }

    public function test_update_returns_404_for_another_users_field(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
        ]);

        $this->actingAs($user)
            ->putJson("/api/fields/{$field->id}", ['name' => 'hijack'])
            ->assertStatus(404);
    }

    public function test_update_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
        ]);

        $this->actingAs($qa)
            ->putJson("/api/fields/{$field->id}", ['name' => 'hack'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $resource = Resource::factory()->create();
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
        ]);

        $this->putJson("/api/fields/{$field->id}", [])->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/fields/{field}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_field_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
        ]);

        $this->actingAs($user)
            ->deleteJson("/api/fields/{$field->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('fields', ['id' => $field->id]);
    }

    public function test_destroy_deletes_dto_owned_field_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $dto->id,
            'fieldable_type' => RequestDTO::class,
        ]);

        $this->actingAs($user)
            ->deleteJson("/api/fields/{$field->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('fields', ['id' => $field->id]);
    }

    public function test_destroy_returns_404_for_another_users_field(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
        ]);

        $this->actingAs($user)
            ->deleteJson("/api/fields/{$field->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('fields', ['id' => $field->id]);
    }

    public function test_destroy_returns_404_for_frontend_role(): void
    {
        $owner = User::factory()->create();
        $frontend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->frontend()->create(['project_id' => $project->id, 'user_id' => $frontend->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
        ]);

        $this->actingAs($frontend)
            ->deleteJson("/api/fields/{$field->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('fields', ['id' => $field->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $resource = Resource::factory()->create();
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
        ]);

        $this->deleteJson("/api/fields/{$field->id}")->assertStatus(401);
    }

    public function test_destroy_cascades_when_dto_is_deleted(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);
        Field::factory()->count(3)->create([
            'fieldable_id' => $dto->id,
            'fieldable_type' => RequestDTO::class,
        ]);

        $this->assertDatabaseCount('fields', 3);

        $dto->delete();

        $this->assertDatabaseCount('fields', 0);
    }

    public function test_destroy_cascades_when_resource_is_deleted(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        Field::factory()->count(3)->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
        ]);

        $this->assertDatabaseCount('fields', 3);

        $resource->delete();

        $this->assertDatabaseCount('fields', 0);
    }

    // -------------------------------------------------------------------------
    // POST /api/dtos/{dto}/fields/batch
    // -------------------------------------------------------------------------

    public function test_store_batch_for_dto_creates_all_fields_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $response = $this->actingAs($user)->postJson("/api/dtos/{$dto->id}/fields/batch", [
            'fields' => [
                ['name' => 'id', 'type' => 'string', 'required' => true, 'nullable' => false],
                ['name' => 'email', 'type' => 'string', 'required' => true, 'example' => 'user@example.com'],
                ['name' => 'age', 'type' => 'integer', 'required' => false, 'nullable' => true],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.name', 'id')
            ->assertJsonPath('data.0.fieldable_id', $dto->id)
            ->assertJsonPath('data.0.fieldable_type', 'dto')
            ->assertJsonPath('data.1.name', 'email')
            ->assertJsonPath('data.1.example', 'user@example.com')
            ->assertJsonPath('data.2.type', 'integer')
            ->assertJsonPath('data.2.nullable', true);

        $this->assertDatabaseCount('fields', 3);
        $this->assertDatabaseHas('fields', ['name' => 'id', 'fieldable_id' => $dto->id]);
        $this->assertDatabaseHas('fields', ['name' => 'email', 'fieldable_id' => $dto->id]);
        $this->assertDatabaseHas('fields', ['name' => 'age', 'fieldable_id' => $dto->id]);
    }

    public function test_store_batch_for_dto_persists_descriptions_and_rejects_one_over_the_cap(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)->postJson("/api/dtos/{$dto->id}/fields/batch", [
            'fields' => [
                ['name' => 'born_on', 'type' => 'string', 'description' => 'format: date'],
                ['name' => 'age', 'type' => 'integer'],
            ],
        ])->assertStatus(201)
            ->assertJsonPath('data.0.description', 'format: date')
            ->assertJsonPath('data.1.description', null);

        $this->assertDatabaseHas('fields', ['fieldable_id' => $dto->id, 'name' => 'born_on', 'description' => 'format: date']);
        $this->assertDatabaseHas('fields', ['fieldable_id' => $dto->id, 'name' => 'age', 'description' => null]);

        $this->actingAs($user)->postJson("/api/dtos/{$dto->id}/fields/batch", [
            'fields' => [['name' => 'notes', 'type' => 'string', 'description' => str_repeat('a', 10001)]],
        ])->assertStatus(422)->assertJsonValidationErrors(['fields.0.description']);
    }

    public function test_store_batch_for_resource_persists_a_description(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->postJson("/api/resources/{$resource->id}/fields/batch", [
            'fields' => [['name' => 'email', 'type' => 'string', 'description' => 'format: email · max 255']],
        ])->assertStatus(201)->assertJsonPath('data.0.description', 'format: email · max 255');

        $this->assertDatabaseHas('fields', ['fieldable_id' => $resource->id, 'name' => 'email', 'description' => 'format: email · max 255']);
    }

    public function test_store_batch_for_dto_returns_404_for_another_users_dto(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->postJson("/api/dtos/{$dto->id}/fields/batch", [
                'fields' => [['name' => 'hijack', 'type' => 'string']],
            ])
            ->assertStatus(404);

        $this->assertDatabaseCount('fields', 0);
    }

    public function test_store_batch_for_dto_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($qa)
            ->postJson("/api/dtos/{$dto->id}/fields/batch", [
                'fields' => [['name' => 'hack', 'type' => 'string']],
            ])
            ->assertStatus(404);

        $this->assertDatabaseCount('fields', 0);
    }

    public function test_store_batch_for_dto_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->postJson("/api/dtos/{$dto->id}/fields/batch", [
            'fields' => [['name' => 'foo', 'type' => 'string']],
        ])->assertStatus(401);
    }

    public function test_store_batch_for_dto_rejects_missing_fields_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->postJson("/api/dtos/{$dto->id}/fields/batch", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['fields']);
    }

    // -------------------------------------------------------------------------
    // POST /api/resources/{resource}/fields/batch
    // -------------------------------------------------------------------------

    public function test_store_batch_for_resource_creates_all_fields_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/resources/{$resource->id}/fields/batch", [
            'fields' => [
                ['name' => 'id', 'type' => 'string', 'required' => true, 'nullable' => false],
                ['name' => 'email', 'type' => 'string', 'required' => true, 'nullable' => false, 'example' => 'user@example.com'],
                ['name' => 'age', 'type' => 'integer', 'required' => false, 'nullable' => true],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.name', 'id')
            ->assertJsonPath('data.0.type', 'string')
            ->assertJsonPath('data.0.required', true)
            ->assertJsonPath('data.0.nullable', false)
            ->assertJsonPath('data.0.fieldable_id', $resource->id)
            ->assertJsonPath('data.0.fieldable_type', 'resource')
            ->assertJsonPath('data.1.name', 'email')
            ->assertJsonPath('data.1.example', 'user@example.com')
            ->assertJsonPath('data.2.name', 'age')
            ->assertJsonPath('data.2.type', 'integer')
            ->assertJsonPath('data.2.nullable', true)
            ->assertJsonStructure(['data' => [['id', 'fieldable_id', 'fieldable_type', 'name', 'type', 'required', 'nullable', 'default_value', 'example', 'enum_values', 'resource_id', 'created_at', 'updated_at']]]);

        $this->assertDatabaseCount('fields', 3);
        $this->assertDatabaseHas('fields', ['name' => 'id', 'fieldable_id' => $resource->id]);
        $this->assertDatabaseHas('fields', ['name' => 'email', 'fieldable_id' => $resource->id]);
        $this->assertDatabaseHas('fields', ['name' => 'age', 'fieldable_id' => $resource->id]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.0.id'));
    }

    public function test_store_batch_for_resource_returns_404_for_another_users_resource(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields/batch", [
                'fields' => [['name' => 'hijack', 'type' => 'string']],
            ])
            ->assertStatus(404);

        $this->assertDatabaseCount('fields', 0);
    }

    public function test_store_batch_for_resource_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($qa)
            ->postJson("/api/resources/{$resource->id}/fields/batch", [
                'fields' => [['name' => 'hack', 'type' => 'string']],
            ])
            ->assertStatus(404);

        $this->assertDatabaseCount('fields', 0);
    }

    public function test_store_batch_for_resource_requires_authentication(): void
    {
        $resource = Resource::factory()->create();

        $this->postJson("/api/resources/{$resource->id}/fields/batch", [
            'fields' => [['name' => 'foo', 'type' => 'string']],
        ])->assertStatus(401);
    }

    public function test_store_batch_for_resource_rejects_missing_fields_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields/batch", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['fields']);
    }

    public function test_store_batch_for_resource_rejects_empty_fields_array(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields/batch", ['fields' => []])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['fields']);
    }

    public function test_store_batch_for_resource_rejects_missing_name_on_item(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields/batch", [
                'fields' => [['type' => 'string']],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['fields.0.name']);
    }

    public function test_store_batch_for_resource_rejects_invalid_type_on_item(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields/batch", [
                'fields' => [['name' => 'foo', 'type' => 'not_a_type']],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['fields.0.type']);
    }

    public function test_store_batch_for_resource_persists_resource_id_links(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $linked = Resource::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/resources/{$resource->id}/fields/batch", [
            'fields' => [
                ['name' => 'token', 'type' => 'string'],
                ['name' => 'user', 'type' => 'object', 'resource_id' => $linked->id],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.0.resource_id', null)
            ->assertJsonPath('data.1.resource_id', $linked->id);

        $this->assertDatabaseHas('fields', ['name' => 'user', 'resource_id' => $linked->id]);
    }

    public function test_store_batch_for_resource_rejects_self_referencing_resource_id_on_item(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/resources/{$resource->id}/fields/batch", [
                'fields' => [['name' => 'self', 'type' => 'object', 'resource_id' => $resource->id]],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource_id']);

        $this->assertDatabaseCount('fields', 0);
    }

    public function test_enum_labels_are_returned_but_the_api_never_sets_them(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $dto = RequestDTO::factory()->create(['endpoint_id' => $endpoint->id]);

        $response = $this->actingAs($user)->postJson("/api/dtos/{$dto->id}/fields", [
            'name' => 'status',
            'type' => 'enum',
            'enum_values' => ['1', '2'],
            'enum_labels' => ['Unpaid', 'Paid'],
        ]);

        $response->assertStatus(201)->assertJsonPath('data.enum_labels', null);
        $field = Field::findOrFail($response->json('data.id'));
        $this->assertNull($field->enum_labels);

        $field->update(['enum_labels' => ['Unpaid', 'Paid']]);
        $this->actingAs($user)->putJson("/api/fields/{$field->id}", ['enum_labels' => ['Hacked', 'Hacked']])
            ->assertStatus(200)
            ->assertJsonPath('data.enum_labels', ['Unpaid', 'Paid']);
    }

    public function test_editing_enum_values_keeps_each_label_with_its_value(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $field = Field::factory()->create([
            'fieldable_id' => $resource->id,
            'fieldable_type' => Resource::class,
            'name' => 'status',
            'type' => FieldType::Enum->value,
            'enum_values' => ['1', '2', '3'],
            'enum_labels' => ['Unpaid', 'Paid', null],
        ]);

        // Reordered, one dropped, one added: Paid stays with 2, the new value has no label.
        $this->actingAs($user)->putJson("/api/fields/{$field->id}", ['enum_values' => ['2', '3', '4']])
            ->assertStatus(200)
            ->assertJsonPath('data.enum_labels', ['Paid', null, null]);

        // No labelled value left → no labels.
        $this->actingAs($user)->putJson("/api/fields/{$field->id}", ['enum_values' => ['3', '4']])
            ->assertStatus(200)
            ->assertJsonPath('data.enum_labels', null);
        $this->assertNull($field->fresh()->enum_labels);
    }

    public function test_alternatives_are_never_set_by_the_api_and_go_when_the_type_changes(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $shape = ['type' => 'string', 'nullable' => false, 'enum_values' => null, 'fields' => null];

        $created = $this->actingAs($user)->postJson("/api/resources/{$resource->id}/fields", ['name' => 'code', 'type' => 'integer', 'alternatives' => [$shape]])
            ->assertStatus(201)
            ->assertJsonPath('data.alternatives', null);
        $field = Field::findOrFail($created->json('data.id'));
        $field->update(['alternatives' => [$shape]]);

        // The editor resends the type it has; only a different one makes the import's shapes stale.
        $this->actingAs($user)->putJson("/api/fields/{$field->id}", ['type' => 'integer', 'resource_id' => null, 'description' => 'Ours', 'alternatives' => []])
            ->assertStatus(200)
            ->assertJsonCount(1, 'data.alternatives');
        $this->actingAs($user)->putJson("/api/fields/{$field->id}", ['type' => 'boolean'])
            ->assertStatus(200)
            ->assertJsonPath('data.alternatives', null);
    }
}
