<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\EndpointExampleDTO;
use App\Http\Requests\StoreEndpointExampleRequest;
use App\Http\Requests\UpdateEndpointExampleRequest;
use App\Http\Resources\EndpointExampleResource;
use App\Services\EndpointExampleService;
use App\Services\EndpointService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class EndpointExampleController extends BaseController
{
    public function __construct(
        private readonly EndpointExampleService $endpointExampleService,
        private readonly EndpointService $endpointService,
    ) {}

    /**
     * List saved examples.
     *
     * Returns every example of the endpoint, in the order the app shows them. Any member of the
     * project can read it; a project you are not a member of answers 404.
     */
    public function index(Request $request, string $endpoint): AnonymousResourceCollection
    {
        $endpoint = $this->endpointService->findForUser($request->user(), $endpoint);

        return EndpointExampleResource::collection(
            $this->endpointExampleService->list($endpoint)
        );
    }

    /**
     * Create an example.
     *
     * Adds an example of the endpoint and returns it. The body is validated first; a failed check
     * answers 422 with the field errors. Needs the right to edit the project; a project you are
     * not a member of, or may not edit, answers 404.
     */
    public function store(StoreEndpointExampleRequest $request, string $endpoint): JsonResponse
    {
        $endpoint = $this->endpointService->findForUser($request->user(), $endpoint);
        $example = $this->endpointExampleService->create(
            $endpoint,
            EndpointExampleDTO::fromArray($request->validated())
        );
        $resource = new EndpointExampleResource($example);

        return $resource->response()->setStatusCode(201);
    }

    /**
     * Show an example.
     *
     * Returns one example with its current values. Any member of the project can read it; a
     * project you are not a member of answers 404.
     */
    public function show(Request $request, string $example): EndpointExampleResource
    {
        return new EndpointExampleResource(
            $this->endpointExampleService->findForUser($request->user(), $example)
        );
    }

    /**
     * Update an example.
     *
     * Changes the sent fields of the example and returns it. Fields left out stay as they are; a
     * failed check answers 422. Needs the right to edit the project; a project you are not a
     * member of, or may not edit, answers 404.
     */
    public function update(UpdateEndpointExampleRequest $request, string $example): EndpointExampleResource
    {
        $model = $this->endpointExampleService->update(
            $this->endpointExampleService->findForUser($request->user(), $example),
            EndpointExampleDTO::fromArray($request->validated())
        );

        return new EndpointExampleResource($model);
    }

    /**
     * Delete an example.
     *
     * Removes the example for good and answers 204 with no body. Needs the right to edit the
     * project; a project you are not a member of, or may not edit, answers 404.
     */
    public function destroy(Request $request, string $example): Response
    {
        $this->endpointExampleService->delete(
            $this->endpointExampleService->findForUser($request->user(), $example)
        );

        return response()->noContent();
    }
}
