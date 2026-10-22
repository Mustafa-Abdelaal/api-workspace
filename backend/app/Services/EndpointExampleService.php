<?php

namespace App\Services;

use App\DataTransferObjects\EndpointExampleDTO;
use App\Models\Endpoint;
use App\Models\EndpointExample;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use stdClass;

class EndpointExampleService extends BaseService
{
    public function __construct(
        private readonly EndpointExample $endpointExample,
    ) {}

    public function getModel(): Model
    {
        return $this->endpointExample;
    }

    public function list(Endpoint $endpoint): Collection
    {
        return $endpoint->examples()->orderBy('order')->get();
    }

    public function create(Endpoint $endpoint, EndpointExampleDTO $dto): EndpointExample
    {
        return $endpoint->examples()->create(self::oneResponseBody($dto->toArray()));
    }

    public function findForUser(User $user, string $id): EndpointExample
    {
        /** @var EndpointExample */
        return $this->getQuery()
            ->whereHas('endpoint.project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->whereHas('endpoint', Endpoint::visibleTo($user))
            ->findOrFail($id);
    }

    /** An edit makes the example the editor's: a generated one stops being generated, so a later
     *  import never rewrites or deletes it (UX-sync-no-examples). */
    public function update(EndpointExample $example, EndpointExampleDTO $dto): EndpointExample
    {
        $example->update([...self::oneResponseBody($dto->toArray()), 'generated' => false]);

        return $example;
    }

    /** An example has one response body, JSON or text (UX-examples-text-headers): writing one clears
     *  the other, so a partial update, or a `[]` body that `prohibits` treats as absent, never leaves both.
     *
     *  @param array<string, mixed> $attributes @return array<string, mixed> */
    private static function oneResponseBody(array $attributes): array
    {
        if (($attributes['response_body_text'] ?? null) !== null) {
            $attributes['response_body'] = null;
        } elseif (($attributes['response_body'] ?? null) !== null) {
            $attributes['response_body_text'] = null;
        }

        return $attributes;
    }

    public function delete(EndpointExample $example): void
    {
        $example->delete();
    }

    /**
     * Import path (UX-sync-no-examples, ADR 038 §2): makes each endpoint's generated "From contract"
     * examples exactly `$expected`. They are matched by name, so an example open in a tab keeps its
     * id, and only what differs is written; one the contract no longer yields goes. Saved and
     * imported examples are never touched.
     *
     * @param  array<string, list<array<string, mixed>>>  $expected  endpoint id => the examples' attributes, in list order
     */
    public function syncGeneratedForImport(Project $project, array $expected): void
    {
        if ($expected === []) {
            return;
        }

        $current = $this->getQuery()
            ->where('generated', true)
            ->whereIn('endpoint_id', array_keys($expected))
            ->whereHas('endpoint', fn ($q) => $q->where('project_id', $project->id))
            ->get()
            ->groupBy('endpoint_id');

        foreach ($expected as $endpointId => $examples) {
            /** @var Collection<string, EndpointExample> $rows */
            $rows = ($current->get($endpointId) ?? new Collection)->keyBy('name');
            foreach ($examples as $order => $attributes) {
                $attributes = [...$attributes, 'order' => $order];
                /** @var EndpointExample|null $row */
                $row = $rows->pull($attributes['name']);
                if ($row === null) {
                    $this->getQuery()->create([...$attributes, 'endpoint_id' => $endpointId, 'generated' => true]);
                } elseif ($this->differs($row, $attributes)) {
                    $row->update($attributes);
                }
            }
            foreach ($rows as $stale) {
                $stale->delete();
            }
        }
    }

    /** Whether any attribute differs from the row's. JSON is compared with object keys sorted,
     *  since MySQL's JSON columns store them in their own order. @param array<string, mixed> $attributes */
    private function differs(EndpointExample $row, array $attributes): bool
    {
        foreach ($attributes as $key => $value) {
            if (self::canonical($row->getAttribute($key)) !== self::canonical($value)) {
                return true;
            }
        }

        return false;
    }

    private static function canonical(mixed $value): string
    {
        return (string) json_encode(self::sorted(json_decode((string) json_encode($value))));
    }

    private static function sorted(mixed $value): mixed
    {
        if ($value instanceof stdClass) {
            $properties = get_object_vars($value);
            ksort($properties);

            return (object) array_map(self::sorted(...), $properties);
        }

        return is_array($value) ? array_map(self::sorted(...), $value) : $value;
    }
}
