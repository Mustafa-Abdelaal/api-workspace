<?php

namespace App\Http\Resources;

use App\Models\RequestHistoryEntry;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RequestHistoryEntryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var RequestHistoryEntry $entry */
        $entry = $this->resource;

        return [
            'id' => $this->id,
            'endpoint_id' => $this->endpoint_id,
            'kind' => $entry->kind->value,
            'method' => $this->method,
            'url' => $this->url,
            'request_headers' => $this->request_headers,
            'request_body' => $this->request_body,
            'response_status_code' => $this->response_status_code,
            'response_headers' => $this->response_headers,
            'response_body' => $this->response_body,
            'duration_ms' => $this->duration_ms,
            // Null on rows saved before ADR 039 §8, and on requests sent without a named login.
            'auth_login_name' => $entry->auth_login_name,
            // Who sent it (UX-history-no-sender): the sender's id and name; null on rows saved before it,
            // and after the member's account is deleted (removal from a project keeps the name).
            'sent_by' => $entry->sent_by,
            'sent_by_name' => $entry->sender?->name,
            'created_at' => $this->created_at,
        ];
    }
}
