# What the fixture exercises (score each importer against these rows)

| # | Feature in the fixture | Where in orders.postman_collection.json |
|--:|:--|:--|
| 1 | Folder tree, 3 levels deep (Orders > Archived > Legacy), order kept | item[1].item[5] |
| 2 | Collection-level bearer auth `{{access_token}}`, inherited by requests with no `auth` | collection `auth`; Misc requests |
| 3 | Folder-level basic auth override, inherited by its requests | folder Orders `auth` |
| 4 | Request-level `noauth` | Login, Delete archived order, Health |
| 5 | OAuth2 client credentials: grant, token URL, client id/secret, scope, client auth = header | Refresh token |
| 6 | API key auth in a header | Search |
| 7 | Digest auth | Digest auth |
| 8 | Collection variables, one disabled | collection `variable` |
| 9 | Environment: plain values, `secret` type values, a disabled value | staging.postman_environment.json |
| 10 | Query params: one disabled, one with a description | List orders |
| 11 | Path variable `:orderId` with a value and description | Get order by id |
| 12 | Headers: one disabled with a description | List orders |
| 13 | Raw JSON body with `{{variables}}` | Login, Create order |
| 14 | Dynamic variables `{{$guid}}`, `{{$isoTimestamp}}` | Create order (header and body), collection pre-request |
| 15 | form-data: text row, file row with a local path, disabled row | Upload invoice |
| 16 | urlencoded with a repeated key `tags[]` | Search |
| 17 | GraphQL body | GraphQL query |
| 18 | Binary file body | Upload binary |
| 19 | GET with a body (`protocolProfileBehavior.disableBodyPruning`) | GET with body |
| 20 | Custom method PURGE, and HEAD | Custom method PURGE, Health |
| 21 | Saved examples: two on one request (200 and 422), with headers and body | Login, Get order by id |
| 22 | Scripts: collection pre-request + test, folder pre-request, request test scripts that save a token / id to a variable and assert | collection, Orders, Login, Create order |
| 23 | Descriptions: collection, folder, request, param, header | many |
| 24 | Absolute URL with no variables | Health |
| 25 | How the user is told about anything dropped or changed | — |
