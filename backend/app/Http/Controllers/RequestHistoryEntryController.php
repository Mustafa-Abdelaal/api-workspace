<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\RequestHistoryEntryDTO;
use App\Http\Requests\StoreRequestHistoryEntryRequest;
use App\Http\Resources\RequestHistoryEntryResource;
use App\Services\EndpointService;
use App\Services\RequestHistoryEntryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class RequestHistoryEntryController extends BaseController
{
    public function __construct(
        private readonly RequestHistoryEntryService $requestHistoryEntryService,
        private readonly EndpointService $endpointService,
    ) {}

    public function index(Request $request, string $endpoint): AnonymousResourceCollection
    {
        $endpoint = $this->endpointService->findForUser($request->user(), $endpoint);

        return RequestHistoryEntryResource::collection(
            $this->requestHistoryEntryService->list($endpoint)
        );
    }

    public function store(StoreRequestHistoryEntryRequest $request, string $endpoint): JsonResponse
    {
        $endpoint = $this->endpointService->findForUser($request->user(), $endpoint);
        $entry = $this->requestHistoryEntryService->create(
            $endpoint,
            RequestHistoryEntryDTO::fromArray($request->validated()),
            $request->user()
        );
        $resource = new RequestHistoryEntryResource($entry);

        return $resource->response()->setStatusCode(201);
    }

    public function clear(Request $request, string $endpoint): Response
    {
        $endpoint = $this->endpointService->findForUser($request->user(), $endpoint);
        $this->requestHistoryEntryService->clear($endpoint);

        return response()->noContent();
    }
}
