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
            /** @example 01JD492BPKW5PZ6V8NT9MVTB4S */
            'id' => $this->id,
            /** @example 01JD49ADP16N2B2K0BENRS2505 */
            'fieldable_id' => $this->fieldable_id,
            /** @example dto */
            'fieldable_type' => match ($this->fieldable_type) {
                RequestDTO::class => 'dto',
                Resource::class => 'resource',
                Endpoint::class => 'endpoint',
                default => throw new \UnexpectedValueException("Unknown fieldable_type: {$this->fieldable_type}"),
            },
            /** @example customer_email */
            'name' => $this->name,
            /** @example string */
            'type' => $this->type,
            /** @example true */
            'required' => $this->required,
            /** @example true */
            'nullable' => $this->nullable,
            /** @example maya.cohen@example.com */
            'default_value' => $this->default_value,
            /** @example maya.cohen@example.com */
            'example' => $this->example,
            /** @example The buyer's login email. */
            'description' => $field->description,
            /** @example [] */
            'enum_values' => $this->enum_values,
            /** @example [] */
            'enum_labels' => $field->enum_labels,
            /** @example maya.cohen@example.com */
            'sample_value' => $field->sample_value,
            /** @example [] */
            'alternatives' => $field->alternatives,
            /** @example 01JDCSR14V45TST5AZPD4147E1 */
            'resource_id' => $this->resource_id,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
