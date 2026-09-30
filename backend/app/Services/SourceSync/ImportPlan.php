<?php

namespace App\Services\SourceSync;

/** Everything an OpenAPI document asks of a project, built without touching the database. */
final class ImportPlan
{
    public function __construct(
        /** @var list<PlannedEndpoint> in document order, duplicate keys dropped */
        public readonly array $endpoints,
        /** @var list<PlannedResource> components reachable from a 2xx response */
        public readonly array $resources,
        /** An absolute `servers[0].url`, with server variables written as `{{name}}`. */
        public readonly ?string $baseUrl,
        /** @var array<string, string> server variable name => default */
        public readonly array $serverVariables,
    ) {}
}
