<?php

namespace App\Http\Resources;

use App\Models\EndpointExample;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class EndpointExampleResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var EndpointExample $example */
        $example = $this->resource;

        return [
            'id' => $this->id,
            'endpoint_id' => $this->endpoint_id,
            'name' => $this->name,
            'request_method' => $this->request_method,
            'request_url' => $this->request_url,
            'request_headers' => $this->request_headers,
            'request_query_params' => $this->request_query_params,
            'request_body' => $this->request_body,
            'response_status_code' => $this->response_status_code,
            'response_body' => $this->response_body,
            // UX-examples-text-headers: the documented response headers, and a body that isn't JSON.
            'response_headers' => $example->response_headers,
            'response_body_text' => $example->response_body_text,
            'contract_snapshot' => $this->contract_snapshot,
            // A "From contract" example an import generated (UX-sync-no-examples): read-only in the UI
            // on a source-managed endpoint, rewritten by every import.
            'generated' => $example->generated,
            'order' => $this->order,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
