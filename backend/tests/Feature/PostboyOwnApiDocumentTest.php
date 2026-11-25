<?php

namespace Tests\Feature;

use App\Models\EndpointExample;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

// The OpenAPI document Postboy exports about itself (`scramble:export`) is what the deploy pushes into
// the official "Postboy API" project. These tests keep "every endpoint, with notes" true: a route added
// to routes/api.php without a PHPDoc summary and description fails here, not in production.
class PostboyOwnApiDocumentTest extends TestCase
{
    use RefreshDatabase;

    private const METHODS = ['get', 'put', 'post', 'delete', 'patch', 'options', 'head', 'trace'];

    /** Generating the document parses every controller, so it runs once per test process. @var array<string, mixed>|null */
    private static ?array $document = null;

    /** @return array<string, mixed> */
    private function exportDocument(): array
    {
        if (self::$document === null) {
            ini_set('memory_limit', '768M'); // the generator holds every parsed controller at once
            $path = (string) tempnam(sys_get_temp_dir(), 'postboy-api-');
            $this->artisan('scramble:export', ['--path' => $path])->assertSuccessful();
            self::$document = json_decode((string) file_get_contents($path), true, flags: JSON_THROW_ON_ERROR);
            unlink($path);
        }

        return self::$document;
    }

    /** @return list<string> "METHOD /path" for every route under api/, in OpenAPI form (no api prefix). */
    private function apiRoutes(): array
    {
        $routes = [];

        foreach (Route::getRoutes()->getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/')) {
                continue;
            }
            foreach ($route->methods() as $method) {
                // HEAD rides with GET, and a resource's PUT|PATCH update is one documented operation (PUT).
                if ($method !== 'HEAD' && ! ($method === 'PATCH' && in_array('PUT', $route->methods(), true))) {
                    $routes[] = $method.' /'.substr($route->uri(), 4);
                }
            }
        }

        return $routes;
    }

    public function test_every_api_route_is_in_the_exported_document(): void
    {
        $document = $this->exportDocument();

        $documented = [];
        foreach ($document['paths'] as $path => $operations) {
            foreach (array_keys($operations) as $method) {
                if (in_array($method, self::METHODS, true)) {
                    $documented[] = strtoupper($method).' '.$path;
                }
            }
        }

        $expected = $this->apiRoutes();
        $this->assertNotEmpty($expected);
        $this->assertSame([], array_values(array_diff($expected, $documented)), 'Routes missing from the exported OpenAPI document.');
        $this->assertSame([], array_values(array_diff($documented, $expected)), 'Documented operations that are not routes.');
    }

    public function test_every_operation_has_a_summary_and_a_description(): void
    {
        $document = $this->exportDocument();

        $missing = [];
        foreach ($document['paths'] as $path => $operations) {
            foreach ($operations as $method => $operation) {
                if (! in_array($method, self::METHODS, true)) {
                    continue;
                }
                foreach (['summary', 'description'] as $field) {
                    if (trim((string) ($operation[$field] ?? '')) === '') {
                        $missing[] = strtoupper($method)." {$path} has no {$field}";
                    }
                }
            }
        }

        $this->assertSame([], $missing, 'Document every controller method with a PHPDoc: a summary line, a blank line, then a description paragraph.');
    }

    /** @param array<string, mixed> $property */
    private function hasExample(array $property): bool
    {
        if (array_key_exists('example', $property) || ($property['examples'] ?? []) !== []) {
            return true;
        }
        // A nullable enum or Resource is `anyOf: [{$ref, examples}, {type: null}]`: the example sits on the branch.
        foreach (['anyOf', 'oneOf', 'allOf'] as $combinator) {
            foreach ($property[$combinator] ?? [] as $branch) {
                if (is_array($branch) && $this->hasExample($branch)) {
                    return true;
                }
            }
        }

        return false;
    }

    public function test_every_request_body_and_resource_field_has_an_example(): void
    {
        $document = $this->exportDocument();
        $schemas = $document['components']['schemas'];
        $missing = [];

        $check = function (string $where, array $schema) use ($schemas, &$missing): void {
            while (isset($schema['$ref'])) {
                $schema = $schemas[substr($schema['$ref'], strlen('#/components/schemas/'))] ?? [];
            }
            foreach ($schema['properties'] ?? [] as $name => $property) {
                // Scramble adds `*_confirmation` itself for a `confirmed` rule; there is no rule key to annotate.
                if (! str_ends_with($name, '_confirmation') && ! $this->hasExample($property)) {
                    $missing[] = "{$where} {$name}";
                }
            }
        };

        foreach ($document['paths'] as $path => $operations) {
            foreach ($operations as $method => $operation) {
                if (in_array($method, self::METHODS, true) && isset($operation['requestBody']['content']['application/json']['schema'])) {
                    $check(strtoupper($method)." {$path} body", $operation['requestBody']['content']['application/json']['schema']);
                }
            }
        }
        foreach ($schemas as $name => $schema) {
            $check("schema {$name}", $schema);
        }

        $this->assertSame([], $missing, 'Give every Form Request rule key and Resource field a PHPDoc `@example`.');

        // The push's free-form `spec` carries a small hand-written OpenAPI document, parsed as an object.
        $spec = $schemas['SyncIntegrationRequest']['properties']['spec']['examples'][0] ?? null;
        $this->assertIsArray($spec);
        $this->assertSame('3.1.0', $spec['openapi'] ?? null);
        $this->assertArrayHasKey('200', $spec['paths']['/orders']['get']['responses'] ?? []);
    }

    public function test_the_exported_document_is_accepted_by_the_sync_route_as_the_deploy_sends_it(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $this->artisan('postboy:official-project')->expectsOutputToContain('pbi_')->assertSuccessful();
        $integration = ProjectIntegration::query()->where('key', 'postboy')->sole();

        // Rotating gives the test a code it knows; the deploy sends the one from the pipeline secret.
        $token = $this->actingAs($admin)->postJson("/api/integrations/{$integration->id}/rotate-token")
            ->assertOk()->json('data.token');
        $this->assertIsString($token);
        $this->app['auth']->forgetGuards();

        $this->putJson('/api/integrations/postboy/sync', [
            'source' => ['generator' => 'dedoc/scramble'],
            'spec' => $this->exportDocument(),
        ], ['Authorization' => "Bearer {$token}"])->assertOk();

        $this->assertGreaterThan(80, $integration->project->endpoints()->count());
        $this->assertDatabaseHas('endpoints', ['project_id' => $integration->project_id, 'method' => 'PUT', 'path' => '/integrations/:key/sync']);

        // The failures every endpoint is tested for (401, 404 and 422 beside the 2xx) reach the project as
        // "From contract" examples, so a member sees what each failure returns before hitting it.
        $examples = EndpointExample::query()
            ->where('generated', true)
            ->whereHas('endpoint', fn ($query) => $query->where('project_id', $integration->project_id))
            ->get()
            ->groupBy('response_status_code');
        foreach ([401, 404, 422] as $status) {
            $this->assertGreaterThan(10, count($examples->get($status) ?? []), "Too few {$status} examples.");
        }
        $this->assertSame('Unauthenticated.', $examples->get(401)?->first()?->response_body->message);
        $this->assertSame('No query results for model.', $examples->get(404)?->first()?->response_body->message);
    }
}
