<?php

namespace App\Services;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Pipeline\Pipeline;

abstract class BaseService
{
    abstract public function getModel(): Model;

    public function getQuery(array $filters = []): Builder
    {
        $query = $this->getModel()->newQuery();

        if (empty($filters['pipeline_filters'])) {
            return $query;
        }

        return app(Pipeline::class)
            ->send($query)
            ->through($filters['pipeline_filters'])
            ->thenReturn();
    }

    protected function find(int|string $id, array $withRelations = [], bool $lockForUpdate = false): Model
    {
        return $this->getQuery()
            ->with($withRelations)
            ->when($lockForUpdate, fn (Builder $q) => $q->lockForUpdate())
            ->findOrFail($id);
    }
}
