<?php

namespace Tests;

use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        // The container's real process env leaks CACHE_STORE=redis (from .env via
        // docker-compose's env_file) into $_SERVER/$_ENV, which .env.testing can't
        // override and ext-redis isn't installed here. Must run before
        // parent::setUp() boots the app, since AppServiceProvider::boot() binds
        // the RateLimiter's cache driver at boot time.
        $_ENV['CACHE_STORE'] = $_SERVER['CACHE_STORE'] = 'array';
        putenv('CACHE_STORE=array');

        parent::setUp();
    }

    protected function createOwnedProject(User $user, array $attributes = []): Project
    {
        $project = Project::factory()->create(['created_by' => $user->id, ...$attributes]);
        ProjectMember::factory()->owner()->create([
            'project_id' => $project->id,
            'user_id' => $user->id,
        ]);

        return $project;
    }
}
