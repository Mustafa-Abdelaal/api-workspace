# API Changelog 1.0.0 vs. 1.1.0


## API Changes

### GET /api/v1/branches
-  endpoint added


### GET /api/v1/customers
- :warning: for the `query` request parameter `per_page`, the max was decreased from `100.00` to `50.00`


### POST /api/v1/invoices
- :warning: added the new required request property `branch_id`
- :warning: the response property `data/paid_at` became nullable for the status `201`
- :warning: added the new `4.00` enum value to the `data/status` response property for the response status `201`
- :warning: the `data/amount` response's property `type` changed from `number` to `string` for status `201`
- :warning: removed the required property `data/currency` from the response with the `201` status
-  added the new optional request property `discount`
-  added the optional property `data/branch_name` to the response with the `201` status


### GET /api/v1/invoices/{invoice}
- :warning: the response property `data/paid_at` became nullable for the status `200`
- :warning: added the new `4.00` enum value to the `data/status` response property for the response status `200`
- :warning: the `data/amount` response's property `type` changed from `number` to `string` for status `200`
- :warning: removed the required property `data/currency` from the response with the `200` status
-  added the optional property `data/branch_name` to the response with the `200` status


### GET /api/v1/payments/{payment}
- :warning: API path removed without deprecation




## Info
-  the API version changed from `1.0.0` to `1.1.0`




