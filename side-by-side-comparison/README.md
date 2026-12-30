# Side-by-side DOCX comparison and review

This sample pairs the Syncfusion JavaScript DOCX Editor with a self-hosted ASP.NET Core service. Syncfusion DocIO compares an original and a revised DOCX. The service converts the original and the comparison, including tracked revisions, to Syncfusion Document Text (SFDT) for the browser. Neither file goes to a public demo service.

## Review a comparison

1. Choose the original and revised DOCX files. Each can be up to 10 MiB.
2. Select **Compare documents**. The original opens read-only on the left. The comparison opens on the right. The editors synchronize scroll positions where supported; matching text may not line up if the page layouts differ.
3. Use the review pane to inspect, accept, or reject insertions and deletions. Select text and choose **Comments** in the comparison editor to leave a note.
4. Resolve all tracked changes, then select **Save approved DOCX** or **Export PDF**. The browser saves the DOCX, including comments. PDF export sends the reviewed DOCX to the same service, where DocIO Renderer converts it to PDF. Keep the DOCX if you need editable comments or a review record.

## Hosting and document handling

The `server/DocumentReview.csproj` project targets .NET 10 and serves the page and API from the same origin. Set `SYNCFUSION_LICENSE_KEY` through the server environment or secret store. PDF layout depends on the fonts installed on the server.

The service binds to loopback by default. For a shared deployment, put it behind an authenticated HTTPS reverse proxy, restrict `AllowedHosts` to the serving hostname, and keep the backend private. The request header guard blocks cross-origin forms; it does not authenticate users. For a confidential deployment, serve the pinned Syncfusion scripts, styles, and fonts from a trusted internal source instead of the sample CDN, and restrict outbound access to what the deployment needs.

The service checks file extensions, ZIP package structure, and size before conversion. It limits concurrent document processing and returns errors without exposing document content. Uploads and generated data stay in request-scoped memory, with no public download paths, saved upload files, or response caching. Disable proxy and application request-body logging and proxy disk buffering for these routes.

## Service interfaces

| Route | Multipart fields | Response |
| --- | --- | --- |
| `POST /api/documenteditor/Compare` | `original`, `revised` | JSON with `original` and `comparison` SFDT objects |
| `POST /api/documenteditor/Pdf` | `document` | PDF attachment |

Both routes require `X-Document-Review: 1`. The Node.js 22 smoke test in `server/smoke-test.mjs` checks invalid uploads, the request guard, the returned tracked revisions, and PDF output. It accepts `REVIEW_TEST_URL` to target the running sample service.

## Reference implementations

- [Suggestion review server](https://github.com/SyncfusionExamples/react-docx-editor-suggestion-review/tree/master/Server-Side)
- [ASP.NET Core Document Editor web service](https://github.com/SyncfusionExamples/EJ2-Document-Editor-Web-Services/tree/master/ASP.NET%20Core)
