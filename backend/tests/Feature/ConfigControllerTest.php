<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ConfigControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_config_returns_200_without_auth(): void
    {
        $response = $this->getJson('/api/config');

        $response->assertStatus(200)
            ->assertJsonStructure(['registration_enabled']);
    }

    public function test_config_reflects_registration_enabled_setting(): void
    {
        config(['app.registration_enabled' => true]);

        $response = $this->getJson('/api/config');

        $response->assertStatus(200)
            ->assertJsonPath('registration_enabled', true);
    }
}
