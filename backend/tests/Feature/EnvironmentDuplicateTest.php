<?php

namespace Tests\Feature;

use App\Models\Environment;
use App\Models\EnvironmentSelection;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use App\Models\VariableOverride;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class EnvironmentDuplicateTest extends TestCase
{
    use RefreshDatabase;

    public function test_duplicate_copies_name_variables_and_secret_flags(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $source = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Staging']);
        $source->variables()->createMany([
            ['key' => 'host', 'value' => 'staging.test', 'is_secret' => false],
            ['key' => 'token', 'value' => 'abc', 'is_secret' => true],
            ['key' => 'empty', 'value' => null, 'is_secret' => null],
        ]);

        $response = $this->actingAs($user)->postJson("/api/environments/{$source->id}/duplicate");

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'Staging (copy)')
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.is_local', false)
            ->assertJsonPath('data.is_active', false);

        $copy = Environment::findOrFail($response->json('data.id'));
        $this->assertNotSame($source->id, $copy->id);
        $this->assertEquals(
            [
                'empty' => [null, null],
                'host' => ['staging.test', false],
                'token' => ['abc', true],
            ],
            $copy->variables->mapWithKeys(fn ($v) => [$v->key => [$v->value, $v->is_secret]])->all()
        );
        $this->assertSame(3, $source->variables()->count());
    }

    public function test_duplicate_cuts_a_long_name_to_255_characters(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $source = Environment::factory()->create(['project_id' => $project->id, 'name' => str_repeat('é', 255)]);

        $response = $this->actingAs($user)->postJson("/api/environments/{$source->id}/duplicate");

        $response->assertStatus(201)->assertJsonPath('data.name', str_repeat('é', 248).' (copy)');
    }

    public function test_duplicate_copies_no_overrides_or_selection(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $source = Environment::factory()->create(['project_id' => $project->id]);
        VariableOverride::factory()->create([
            'project_id' => $project->id,
            'user_id' => $user->id,
            'environment_id' => $source->id,
        ]);
        EnvironmentSelection::query()->create([
            'project_id' => $project->id,
            'user_id' => $user->id,
            'environment_id' => $source->id,
        ]);

        $this->actingAs($user)->postJson("/api/environments/{$source->id}/duplicate")->assertStatus(201);

        $this->assertDatabaseCount('variable_overrides', 1);
        $this->assertDatabaseCount('environment_selections', 1);
        $this->assertDatabaseHas('environment_selections', ['environment_id' => $source->id]);
    }

    public function test_duplicate_requires_authentication(): void
    {
        $source = Environment::factory()->create();

        $this->postJson("/api/environments/{$source->id}/duplicate")->assertStatus(401);
    }

    public function test_duplicate_returns_404_for_another_project(): void
    {
        $user = User::factory()->create();
        $source = Environment::factory()->create(['project_id' => Project::factory()->create()->id]);

        $this->actingAs($user)->postJson("/api/environments/{$source->id}/duplicate")->assertStatus(404);

        $this->assertDatabaseCount('environments', 1);
    }

    public function test_duplicate_returns_404_for_own_and_anothers_local_environment(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectMember::factory()->create(['project_id' => $project->id, 'user_id' => $other->id]);
        foreach ([$user, $other] as $owner) {
            $local = Environment::factory()->create([
                'project_id' => $project->id,
                'name' => 'local',
                'owner_id' => $owner->id,
            ]);

            $this->actingAs($user)->postJson("/api/environments/{$local->id}/duplicate")->assertStatus(404);
        }

        $this->assertSame(2, Environment::query()->where('project_id', $project->id)->whereNotNull('owner_id')->count());
        $this->assertDatabaseMissing('environments', ['name' => 'local (copy)']);
    }

    public function test_duplicate_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $source = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Staging']);

        $this->actingAs($qa)->postJson("/api/environments/{$source->id}/duplicate")->assertStatus(404);

        $this->assertDatabaseMissing('environments', ['name' => 'Staging (copy)']);
    }
}
