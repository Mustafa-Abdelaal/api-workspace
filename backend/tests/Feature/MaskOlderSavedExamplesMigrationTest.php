<?php

namespace Tests\Feature;

use App\Models\AuthArea;
use App\Models\AuthLogin;
use App\Models\Endpoint;
use App\Models\EndpointExample;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

// The one-off clean-up of credentials older saved Examples kept in clear. The rules are pinned by
// SharedCopyRedactorTest and the shared fixture; this checks which rows and columns get rewritten.
class MaskOlderSavedExamplesMigrationTest extends TestCase
{
    use RefreshDatabase;

    private function runMigration(): void
    {
        /** @var Migration $migration */
        $migration = require database_path('migrations/2026_12_08_000001_mask_credentials_in_older_saved_examples.php');
        $migration->up();
    }

    /**
     * An Example saved while the import still stored credentials in clear.
     *
     * @param  array<string, mixed>  $attributes
     */
    private function olderExample(array $attributes): EndpointExample
    {
        return EndpointExample::factory()->create([...$attributes, 'created_at' => '2026-11-01 10:00:00']);
    }

    private function row(EndpointExample $example): object
    {
        return DB::table('endpoint_examples')->where('id', $example->id)->first();
    }

    public function test_masks_secret_values_and_keeps_references_and_the_rest_of_the_example(): void
    {
        $example = $this->olderExample([
            'name' => 'Login',
            'request_url' => 'https://api.test/login?api_key=ak-123456&page=2',
            'request_headers' => ['Authorization' => 'Bearer tok-ABCDEFGH', 'X-Auth-Token' => '{{token}}'],
            'request_query_params' => ['api_key' => 'ak-123456', 'page' => '2'],
            'request_body' => (object) ['username' => 'me', 'password' => 'hunter22', 'client_secret' => '{{secret}}', 'meta' => (object) []],
            'response_headers' => ['Set-Cookie' => 'sid=abcdef'],
            'response_body' => (object) ['echo' => 'tok-ABCDEFGH', 'count' => 2, 'ratio' => 1.5],
            'response_body_text' => 'key ak-123456 accepted',
        ]);
        $updatedAt = $this->row($example)->updated_at;

        $this->runMigration();

        $this->assertSame($updatedAt, $this->row($example)->updated_at);
        $example->refresh();
        $this->assertSame('Login', $example->name);
        $this->assertSame('https://api.test/login?api_key=[redacted]&page=2', $example->request_url);
        // MySQL's JSON columns reorder object keys, so maps compare by value, not order.
        $this->assertEquals(['Authorization' => '[redacted]', 'X-Auth-Token' => '{{token}}'], $example->request_headers);
        $this->assertEquals(['api_key' => '[redacted]', 'page' => '2'], $example->request_query_params);
        $this->assertEquals((object) ['username' => 'me', 'password' => '[redacted]', 'client_secret' => '{{secret}}', 'meta' => (object) []], $example->request_body);
        $this->assertEquals(['Set-Cookie' => '[redacted]'], $example->response_headers);
        $this->assertEquals((object) ['echo' => '[redacted]', 'count' => 2, 'ratio' => 1.5], $example->response_body);
        $this->assertSame('key [redacted] accepted', $example->response_body_text);
    }

    public function test_a_second_run_changes_nothing_and_generated_or_clean_examples_are_never_written(): void
    {
        $leaky = $this->olderExample(['request_headers' => ['Authorization' => 'Bearer tok-ABCDEFGH']]);
        $clean = $this->olderExample(['response_body' => (object) ['id' => 1]]);
        $generated = $this->olderExample(['generated' => true, 'request_body' => (object) ['password' => 'string']]);
        $untouched = [(array) $this->row($clean), (array) $this->row($generated)];

        $this->runMigration();
        $once = (array) $this->row($leaky);
        $this->runMigration();

        $this->assertSame('[redacted]', $leaky->refresh()->request_headers['Authorization']);
        $this->assertSame($once, (array) $this->row($leaky));
        $this->assertSame($untouched, [(array) $this->row($clean), (array) $this->row($generated)]);
    }

    public function test_query_params_that_only_look_like_credentials_survive_with_their_echoes(): void
    {
        $example = $this->olderExample([
            'request_url' => 'https://api.test/products?keyword=laptops&author=Alice99&sort_key=price_desc',
            'request_query_params' => ['keyword' => 'laptops', 'author' => 'Alice99', 'sort_key' => 'price_desc'],
            'response_body' => (object) ['category' => 'laptops', 'by' => 'Alice99'],
            'response_body_text' => 'laptops sorted by price_desc',
        ]);
        $before = (array) $this->row($example);

        $this->runMigration();

        $this->assertSame($before, (array) $this->row($example));
    }

    public function test_masks_the_query_param_the_endpoints_own_or_inherited_auth_injects(): void
    {
        $apiKeyIn = fn (string $name) => ['keyLocation' => 'query', 'keyParamName' => $name];
        $own = Endpoint::factory()->create(['auth_type' => 'api_key', 'auth_config' => $apiKeyIn('sig')]);
        $inheriting = Endpoint::factory()->create(['auth_type' => 'inherit']);
        $area = AuthArea::factory()->create(['project_id' => $inheriting->project_id]);
        AuthLogin::factory()->create(['auth_area_id' => $area->id, 'auth_type' => 'api_key', 'auth_config' => $apiKeyIn('subscription')]);
        $signed = $this->olderExample(['endpoint_id' => $own->id, 'request_url' => '/items?sig=abc123def&subscription=gold']);
        $subscribed = $this->olderExample(['endpoint_id' => $inheriting->id, 'request_url' => '/items?subscription=abc123def&sig=1']);

        $this->runMigration();

        $this->assertSame('/items?sig=[redacted]&subscription=gold', $signed->refresh()->request_url);
        $this->assertSame('/items?subscription=[redacted]&sig=1', $subscribed->refresh()->request_url);
    }

    public function test_examples_created_after_the_import_began_masking_are_left_alone(): void
    {
        $example = EndpointExample::factory()->create([
            'request_headers' => ['Authorization' => 'Bearer tok-ABCDEFGH'],
            'created_at' => '2026-11-17 00:00:00',
        ]);

        $this->runMigration();

        $this->assertSame('Bearer tok-ABCDEFGH', $example->refresh()->request_headers['Authorization']);
    }
}
