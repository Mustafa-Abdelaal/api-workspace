<?php

namespace App\Http\Resources;

use App\Models\Endpoint;
use App\Models\Field;
use App\Models\RequestDTO;
use App\Models\Resource;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class FieldResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var Field $field */
        $field = $this->resource;

        return [
            'id' => $this->id,
            'fieldable_id' => $this->fieldable_id,
            'fieldable_type' => match ($this->fieldable_type) {
                RequestDTO::class => 'dto',
                Resource::class => 'resource',
                Endpoint::class => 'endpoint',
                default => throw new \UnexpectedValueException("Unknown fieldable_type: {$this->fieldable_type}"),
            },
            'name' => $this->name,
            'type' => $this->type,
            'required' => $this->required,
            'nullable' => $this->nullable,
            'default_value' => $this->default_value,
            'example' => $this->example,
            'description' => $field->description,
            'enum_values' => $this->enum_values,
            'enum_labels' => $field->enum_labels,
            'sample_value' => $field->sample_value,
            'resource_id' => $this->resource_id,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
