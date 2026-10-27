<?php

namespace Tests\Feature;

use App\Enums\AuthType;
use App\Models\Endpoint;
use App\Models\EndpointExample;
use App\Models\Project;
use App\Models\RequestHistoryEntry;
use App\Models\ScenarioRun;
use App\Services\AuthLoginService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

// HIST-MASK B: the one-off migration that masks History rows, saved Examples and Workflow runs stored
// before the frontend masked them. The rules themselves are pinned by SharedCopyRedactorTest and the
// shared fixture; this checks which rows and columns the migration rewrites, and what it leaves alone.
class MaskSavedSharedCopiesMigrationTest extends TestCase
{
    use RefreshDatabase;

    private function runMigration(): void
    {
        /** @var Migration $migration */
        $migration = require database_path('migrations/2026_10_26_000001_mask_credentials_in_saved_shared_copies.php');
        $migration->up();
    }

    public function test_masks_a_history_rows_request_body_response_headers_and_response_body(): void
    {
        $entry = RequestHistoryEntry::factory()->create([
            'method' => 'POST',
            'url' => 'https://api.test/login',
            'request_headers' => ['Authorization' => '[redacted]', 'Accept' => 'application/json'],
            'request_body' => '{"email":"a@b.co","password":"hunter22"}',
            'response_headers' => ['Content-Type' => 'application/json', 'Set-Cookie' => 'sid=abcdef'],
            'response_body' => '{"access_token":"tok-ABCDEFGH","user":{"email":"a@b.co"}}',
        ]);
        $updatedAt = DB::table('request_history_entries')->where('id', $entry->id)->value('updated_at');

        $this->runMigration();

        // MySQL's JSON columns reorder object keys, so header and variable maps compare by key.
        $row = DB::table('request_history_entries')->where('id', $entry->id)->first();
        $this->assertSame('{"email":"a@b.co","password":"[redacted]"}', $row->request_body);
        $this->assertSame('{"access_token":"[redacted]","user":{"email":"a@b.co"}}', $row->response_body);
        $this->assertEquals(['Content-Type' => 'application/json', 'Set-Cookie' => '[redacted]'], json_decode($row->response_headers, true));
        // Already masked and ordinary request headers, and a URL with no credential param, stay as stored.
        $this->assertEquals(['Authorization' => '[redacted]', 'Accept' => 'application/json'], json_decode($row->request_headers, true));
        $this->assertSame('https://api.test/login', $row->url);
        // A masking pass isn't an edit.
        $this->assertSame($updatedAt, $row->updated_at);
    }

    public function test_leaves_a_history_row_with_nothing_to_mask_byte_for_byte(): void
    {
        $entry = RequestHistoryEntry::factory()->create([
            'request_body' => 'name=widget&count=2',
            'response_headers' => [],
            'response_body' => '{"id": 1, "name": "Widget"}',
        ]);
        $before = (array) DB::table('request_history_entries')->where('id', $entry->id)->first();

        $this->runMigration();

        $this->assertSame($before, (array) DB::table('request_history_entries')->where('id', $entry->id)->first());
    }

    public function test_masks_a_saved_example_but_not_one_generated_from_the_contract(): void
    {
        $saved = EndpointExample::factory()->create([
            'request_body' => ['username' => 'me', 'password' => 'hunter22'],
            'response_body' => ['data' => ['token' => 'tok-ABCDEFGH']],
            'response_headers' => ['X-Auth-Token' => 'tok-ABCDEFGH', 'Content-Type' => 'application/json'],
        ]);
        $text = EndpointExample::factory()->create([
            'response_body_text' => 'session_token="sess-12345678" expires soon',
        ]);
        $generated = EndpointExample::factory()->create([
            'generated' => true,
            'request_body' => ['username' => 'string', 'password' => 'string'],
        ]);

        $this->runMigration();

        $saved->refresh();
        $this->assertEquals((object) ['username' => 'me', 'password' => '[redacted]'], $saved->request_body);
        $this->assertEquals((object) ['data' => (object) ['token' => '[redacted]']], $saved->response_body);
        $this->assertEquals(['X-Auth-Token' => '[redacted]', 'Content-Type' => 'application/json'], $saved->response_headers);
        // Not JSON, so only the plain pass applies; the field rule needs a JSON `"key": "value"` pair.
        $this->assertSame('session_token="sess-12345678" expires soon', $text->refresh()->response_body_text);
        $this->assertEquals((object) ['username' => 'string', 'password' => 'string'], $generated->refresh()->request_body);
    }

    public function test_masks_the_request_credentials_rows_saved_before_09_25_kept_in_clear(): void
    {
        // The project's default auth sends an API key in the query; the endpoint inherits it.
        $project = Project::factory()->create();
        app(AuthLoginService::class)->writeDefaultAuth($project, [
            'default_auth_type' => 'api_key',
            'default_auth_config' => ['type' => 'api_key', 'keyLocation' => 'query', 'keyParamName' => 'access_key'],
        ]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'auth_type' => AuthType::Inherit]);
        $example = EndpointExample::factory()->create([
            'endpoint_id' => $endpoint->id,
            'request_url' => 'https://api.test/items?page=2&access_key=ak-123456',
            'request_headers' => ['Accept' => 'application/json', 'Authorization' => 'Bearer 01jtz88real|0abc', 'Cookie' => 'sid=abc'],
            'request_query_params' => ['page' => '2', 'access_key' => 'ak-123456'],
        ]);
        $entry = RequestHistoryEntry::factory()->create([
            'endpoint_id' => $endpoint->id,
            'url' => 'https://api.test/items?access_key=ak-123456',
            'request_headers' => ['authorization' => 'Basic dXNlcjpwYXNz', 'X-Request-Id' => 'r1'],
        ]);

        $this->runMigration();

        $example->refresh();
        $this->assertSame('https://api.test/items?page=2&access_key=[redacted]', $example->request_url);
        $this->assertEquals(['Accept' => 'application/json', 'Authorization' => '[redacted]', 'Cookie' => '[redacted]'], $example->request_headers);
        $this->assertEquals(['page' => '2', 'access_key' => '[redacted]'], $example->request_query_params);
        $entry->refresh();
        $this->assertSame('https://api.test/items?access_key=[redacted]', $entry->url);
        $this->assertEquals(['authorization' => '[redacted]', 'X-Request-Id' => 'r1'], $entry->request_headers);
    }

    public function test_masks_a_workflow_runs_secret_variables_and_their_values(): void
    {
        $run = ScenarioRun::factory()->create([
            'steps' => [[
                'stepId' => 'step-1',
                'label' => 'Login',
                'blocking' => true,
                'request' => ['method' => 'GET', 'url' => 'https://api.test/me?token=tok-ABCDEFGH'],
                'threads' => [[
                    'threadIndex' => 0,
                    'status' => 'success',
                    'responseStatus' => 200,
                    'durationMs' => 12.5,
                    'responseBody' => '{"access_token":"tok-ABCDEFGH"}',
                    'firedAtMs' => 1.0,
                ]],
            ]],
            'thread_variables' => ['authToken' => 'tok-ABCDEFGH', 'userId' => '42'],
        ]);

        $this->runMigration();

        $run->refresh();
        $this->assertEquals(['authToken' => '[redacted]', 'userId' => '42'], $run->thread_variables);
        $this->assertSame('https://api.test/me?token=[redacted]', $run->steps[0]['request']['url']);
        $this->assertSame('{"access_token":"[redacted]"}', $run->steps[0]['threads'][0]['responseBody']);
        $this->assertSame(12.5, $run->steps[0]['threads'][0]['durationMs']);
    }

    public function test_running_it_again_changes_nothing(): void
    {
        $entry = RequestHistoryEntry::factory()->create([
            'request_body' => '{"password":"hunter22"}',
            'response_body' => '{"token":"tok-ABCDEFGH"}',
        ]);
        $this->runMigration();
        $once = (array) DB::table('request_history_entries')->where('id', $entry->id)->first();

        $this->runMigration();

        $this->assertSame($once, (array) DB::table('request_history_entries')->where('id', $entry->id)->first());
    }
}
