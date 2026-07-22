<?php

namespace Tests\Feature\Admin;

use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminProjectControllerTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        return User::factory()->create(['is_admin' => true]);
    }

    private function member(): User
    {
        return User::factory()->create(['is_admin' => false]);
    }

    public function test_index_returns_all_projects_for_admin(): void
    {
        $admin = $this->admin();
        $owner = User::factory()->create();
        Project::factory()->for($owner, 'createdBy')->count(2)->create();

        $response = $this->actingAs($admin)->getJson('/api/admin/projects');

        $response->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonStructure(['data' => [['id', 'name']]]);
    }

    public function test_index_requires_auth(): void
    {
        $this->getJson('/api/admin/projects')->assertStatus(401);
    }

    public function test_index_returns_403_for_non_admin(): void
    {
        $user = $this->member();

        $this->actingAs($user)->getJson('/api/admin/projects')->assertStatus(403);
    }
}
