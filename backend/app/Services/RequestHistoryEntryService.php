<?php

namespace App\Services;

use App\DataTransferObjects\RequestHistoryEntryDTO;
use App\Models\Endpoint;
use App\Models\RequestHistoryEntry;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;

class RequestHistoryEntryService extends BaseService
{
    private const MAX_ENTRIES_PER_ENDPOINT = 50;

    public function __construct(private readonly RequestHistoryEntry $requestHistoryEntry) {}

    public function getModel(): Model
    {
        return $this->requestHistoryEntry;
    }

    public function list(Endpoint $endpoint): Collection
    {
        return $endpoint->historyEntries()
            ->with('sender:id,name')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(self::MAX_ENTRIES_PER_ENDPOINT)
            ->get();
    }

    public function create(Endpoint $endpoint, RequestHistoryEntryDTO $dto, User $sender): RequestHistoryEntry
    {
        $entry = $endpoint->historyEntries()->create([...$dto->toArray(), 'sent_by' => $sender->id]);
        $entry->load('sender:id,name');

        $this->pruneBeyondCap($endpoint);

        return $entry;
    }

    public function clear(Endpoint $endpoint): void
    {
        $endpoint->historyEntries()->delete();
    }

    private function pruneBeyondCap(Endpoint $endpoint): void
    {
        $staleIds = $endpoint->historyEntries()
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->pluck('id')
            ->slice(self::MAX_ENTRIES_PER_ENDPOINT);

        if ($staleIds->isNotEmpty()) {
            $endpoint->historyEntries()->whereIn('id', $staleIds)->delete();
        }
    }
}
