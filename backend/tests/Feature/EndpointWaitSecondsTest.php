<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request as HttpClientRequest;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

// REQUEST-WAIT-TIME: "Wait up to N seconds" is saved with the endpoint, and the proxy follows it.
class EndpointWaitSecondsTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_is_saved_shown_copied_and_cleared(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $id = $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", ['method' => 'GET', 'path' => '/api/report', 'auth_type' => 'none'])
            ->assertStatus(201)
            ->assertJsonPath('data.wait_seconds', null)
            ->json('data.id');

        $this->putJson("/api/endpoints/{$id}", ['wait_seconds' => 300])->assertStatus(200)->assertJsonPath('data.wait_seconds', 300);
        $this->putJson("/api/endpoints/{$id}", ['name' => 'Report'])->assertStatus(200)->assertJsonPath('data.wait_seconds', 300);
        $this->postJson("/api/endpoints/{$id}/duplicate")->assertStatus(201)->assertJsonPath('data.wait_seconds', 300);
        $this->putJson("/api/endpoints/{$id}", ['wait_seconds' => null])->assertStatus(200)->assertJsonPath('data.wait_seconds', null);
        $this->assertNull(Endpoint::findOrFail($id)->getAttribute('wait_seconds'));
    }

    public function test_it_rejects_a_value_outside_1_to_300(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        foreach ([0, 301, 1.5, 'long'] as $value) {
            $this->actingAs($user)->putJson("/api/endpoints/{$endpoint->id}", ['wait_seconds' => $value])
                ->assertStatus(422)->assertJsonValidationErrors('wait_seconds');
            $this->postJson('/api/proxy/dispatch', ['method' => 'GET', 'url' => 'https://93.184.215.14/', 'timeout_seconds' => $value])
                ->assertStatus(422)->assertJsonValidationErrors('timeout_seconds');
        }
    }

    public function test_it_needs_a_signed_in_member(): void
    {
        $endpoint = Endpoint::factory()->create(['project_id' => $this->createOwnedProject(User::factory()->create())->id]);

        $this->putJson("/api/endpoints/{$endpoint->id}", ['wait_seconds' => 60])->assertStatus(401);
        $this->actingAs(User::factory()->create())->putJson("/api/endpoints/{$endpoint->id}", ['wait_seconds' => 60])->assertStatus(404);
    }

    public function test_a_second_openapi_import_keeps_it(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $spec = fn (string $summary): array => ['spec' => [
            'openapi' => '3.1.0',
            'info' => ['title' => 'RX', 'version' => '1.0.0'],
            'paths' => ['/api/report' => ['get' => ['description' => $summary, 'responses' => ['204' => ['description' => '']]]]],
        ]];

        $this->actingAs($user)->postJson("/api/projects/{$project->id}/openapi-import", $spec('Report'))->assertStatus(200);
        $endpoint = Endpoint::where('project_id', $project->id)->sole();
        $this->putJson("/api/endpoints/{$endpoint->id}", ['wait_seconds' => 90])->assertStatus(200);

        $this->postJson("/api/projects/{$project->id}/openapi-import", $spec('Monthly report'))->assertStatus(200);

        $this->assertSame(90, $endpoint->refresh()->getAttribute('wait_seconds'));
        // The import did rewrite the row it kept the wait on.
        $this->assertSame('Monthly report', $endpoint->description);
    }

    public function test_the_proxy_waits_as_long_as_asked_and_30_seconds_otherwise(): void
    {
        $timeouts = [];
        Http::fake(function (HttpClientRequest $request, array $options) use (&$timeouts) {
            $timeouts[] = $options['timeout'];

            return Http::response('ok');
        });
        $send = ['method' => 'GET', 'url' => 'https://93.184.215.14/report'];

        $this->actingAs(User::factory()->create())->postJson('/api/proxy/dispatch', [...$send, 'timeout_seconds' => 300])->assertStatus(200);
        $this->postJson('/api/proxy/dispatch', $send)->assertStatus(200);

        $this->assertEqualsWithDelta(300, $timeouts[0], 1);
        $this->assertEqualsWithDelta(30, $timeouts[1], 1);
    }

    public function test_a_redirect_shares_the_one_limit_and_still_drops_named_credentials(): void
    {
        $sent = [];
        Http::fake(function (HttpClientRequest $request, array $options) use (&$sent) {
            $sent[] = ['timeout' => $options['timeout'], 'credential' => $request->hasHeader('X-Access-Code')];
            if (count($sent) > 1) {
                return Http::response('ok');
            }
            usleep(1_000_000);

            return Http::response('', 302, ['Location' => 'https://1.1.1.1/landing']);
        });

        $this->actingAs(User::factory()->create())->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://93.184.215.14/report',
            'headers' => ['X-Access-Code' => 'secret'],
            'credential_headers' => ['X-Access-Code'],
            'timeout_seconds' => 5,
        ])->assertStatus(200)->assertJsonPath('status', 200);

        $this->assertCount(2, $sent);
        $this->assertGreaterThan(4, $sent[0]['timeout']);
        $this->assertLessThanOrEqual(4, $sent[1]['timeout']);
        $this->assertSame([true, false], array_column($sent, 'credential'));
    }

    public function test_the_proxy_says_how_long_it_waited(): void
    {
        Http::fake(function () {
            usleep(1_000_000);

            throw new ConnectionException('cURL error 28: Operation timed out');
        });

        $this->actingAs(User::factory()->create())
            ->postJson('/api/proxy/dispatch', ['method' => 'GET', 'url' => 'https://93.184.215.14/report', 'timeout_seconds' => 1])
            ->assertStatus(200)
            ->assertJsonPath('status', 0)
            ->assertJsonPath('statusText', 'Timed out after 1s — the server did not answer');
    }
}
