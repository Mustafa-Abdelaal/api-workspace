<?php

namespace Tests\Unit\Services\SourceSync;

use App\Services\SourceSync\ContractExamples;
use App\Services\SourceSync\ImportPlan;
use App\Services\SourceSync\OpenApiMapper;
use PHPUnit\Framework\TestCase;

// UX-sync-query-param-samples: a query param the document gives no value for gets a generated sample, like a body field.
class QueryParamSampleTest extends TestCase
{
    private function map(array $parameters): ImportPlan
    {
        return (new OpenApiMapper)->map([
            'openapi' => '3.1.0',
            'info' => ['title' => 'Test', 'version' => '1.0.0'],
            'paths' => ['/items' => ['get' => ['parameters' => $parameters, 'responses' => []]]],
            'components' => ['schemas' => []],
        ]);
    }

    /** @return array<string, ?string> the samples by key */
    private function samples(ImportPlan $plan): array
    {
        $samples = [];
        foreach ($plan->endpoints[0]->queryParamDocs as $doc) {
            $this->assertArrayHasKey('sample', $doc);
            $samples[$doc['key']] = $doc['sample'];
        }

        return $samples;
    }

    public function test_a_required_integer_param_gets_a_generated_sample(): void
    {
        $plan = $this->map([['name' => 'per_page', 'in' => 'query', 'required' => true, 'schema' => ['type' => 'integer']]]);

        $this->assertSame('15', $this->samples($plan)['per_page']);
    }

    public function test_a_param_with_an_example_or_default_has_no_sample(): void
    {
        $plan = $this->map([
            ['name' => 'page', 'in' => 'query', 'required' => true, 'schema' => ['type' => 'integer', 'example' => 2]],
            ['name' => 'limit', 'in' => 'query', 'required' => true, 'schema' => ['type' => 'integer', 'default' => 10]],
        ]);

        $this->assertSame(['page' => null, 'limit' => null], $this->samples($plan));
    }

    public function test_an_enum_param_has_no_sample(): void
    {
        $plan = $this->map([['name' => 'status', 'in' => 'query', 'required' => true, 'schema' => ['type' => 'string', 'enum' => ['pending', 'paid']]]]);

        $this->assertSame(['status' => null], $this->samples($plan));
    }

    public function test_the_contract_example_sends_the_sample_for_a_required_param_without_a_value(): void
    {
        $plan = $this->map([
            ['name' => 'per_page', 'in' => 'query', 'required' => true, 'schema' => ['type' => 'integer']],
            ['name' => 'page', 'in' => 'query', 'required' => true, 'schema' => ['type' => 'integer', 'example' => 2]],
            ['name' => 'since', 'in' => 'query', 'schema' => ['type' => 'string', 'format' => 'date']],
        ]);

        $examples = (new ContractExamples($plan))->build($plan->endpoints[0]);

        $this->assertSame(['per_page' => '15', 'page' => '2'], $examples[0]['request_query_params']);
        // The team layer stays seeded only from an example or default (ADR 038 §3).
        $this->assertSame('', $plan->endpoints[0]->queryParams[0]['value']);
    }
}
