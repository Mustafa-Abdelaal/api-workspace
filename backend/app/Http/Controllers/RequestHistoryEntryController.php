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

    /**
     * List an endpoint's history.
     *
     * Returns the requests that were sent for the endpoint, newest first. Any member of the
     * project can read it; a project you are not a member of answers 404.
     */
    public function index(Request $request, string $endpoint): AnonymousResourceCollection
    {
        $endpoint = $this->endpointService->findForUser($request->user(), $endpoint);

        return RequestHistoryEntryResource::collection(
            $this->requestHistoryEntryService->list($endpoint)
        );
    }

    /**
     * Record a sent request.
     *
     * Stores what was sent and received for the endpoint in the history; secrets are masked before
     * saving. Any member of the project can read it; a project you are not a member of answers
     * 404.
     */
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

    /**
     * Clear an endpoint's history.
     *
     * Deletes the history entries of the endpoint and answers 204. Any member of the project can
     * read it; a project you are not a member of answers 404.
     */
    public function clear(Request $request, string $endpoint): Response
    {
        $endpoint = $this->endpointService->findForUser($request->user(), $endpoint);
        $this->requestHistoryEntryService->clear($endpoint);

        return response()->noContent();
    }
}
