# Side-by-side DOCX comparison and review

This sample pairs the Syncfusion JavaScript DOCX Editor with a self-hosted ASP.NET Core service. Syncfusion DocIO compares an original and a revised DOCX. The service converts the original and the comparison, including tracked revisions, to Syncfusion Document Text (SFDT) for the browser. Neither file goes to a public demo service.

## Fictional construction subcontract

This exercise demonstrates document review. It does not replace or integrate with RIXBUILD’s existing approval flow.

| Field | Original V1 | Revised V2 |
| --- | --- | --- |
| Contract value | €86,000 | €92,500 |
| Completion | 30 June 2027 | 15 July 2027 |
| Retention | 5% | 5% |
| Warranty | 36 months | 36 months |

Select **Load fictional subcontract files** to populate the upload panel with the two included DOCX files. Compare them and check that only the contract value and completion date are marked as revisions. DocIO can leave shared text such as the year unmarked. The retention and warranty paragraphs should have no revisions.

## Review a comparison

1. Choose the original and revised DOCX files. Each can be up to 10 MiB.
2. Select **Compare documents**. The original opens read-only on the left. The comparison opens on the right. The editors synchronize scroll positions where supported; matching text may not line up if the page layouts differ.
3. Use the review pane to inspect, accept, or reject insertions and deletions. Select text and choose **Comments** in the comparison editor to leave a note.
4. Resolve all tracked changes, then select **Save approved DOCX** or **Export PDF**. The browser saves the DOCX, including comments. PDF export sends the reviewed DOCX to the same service, where DocIO Renderer converts it to PDF. Keep the DOCX if you need editable comments or a review record.

## Hosting and document handling

The agreed target is plain JavaScript with Syncfusion EJ2 DOCX Editor, hosted by ASP.NET Core on Windows. The front end needs a modern browser and no JavaScript build step. The server project targets .NET 10; use the .NET 10 SDK to build or publish it and the ASP.NET Core .NET 10 Runtime to host it. IIS deployments need the matching .NET Hosting Bundle. Install the document fonts on the Windows host for consistent PDF layout.

| Component | Package or asset | Version |
| --- | --- | --- |
| Browser editor | Syncfusion EJ2 Document Editor and companion assets | 35.1.40 |
| Server conversion and comparison | `Syncfusion.EJ2.WordEditor.AspNet.Core`, including DocIO | 35.1.40 |
| Server PDF export | `Syncfusion.DocIORenderer.Net.Core` | 35.1.40 |

The project also carries SkiaSharp and HarfBuzzSharp Linux native assets for Linux verification. Windows uses the native assets resolved by the Syncfusion package dependencies.

Set `SYNCFUSION_LICENSE_KEY` for the ASP.NET Core process through its environment or secret store. Register the matching EJ2 browser license using Syncfusion’s `ej.base.registerLicense` API after the EJ2 scripts load and before the editor initializes. Provision browser licensing through deployment configuration; do not place the server license in browser code or commit either key.

The server serves the page, fixtures, and API from the same origin. Configure the serving hostname through ASP.NET Core `AllowedHosts` and the binding through `ASPNETCORE_URLS` as needed. Keep the relative API paths when hosting the page and service together.

The service binds to loopback by default. For a shared deployment, put it behind an authenticated HTTPS reverse proxy, restrict `AllowedHosts` to the serving hostname, and keep the backend private. The request header guard blocks cross-origin forms; it does not authenticate users. For a confidential deployment, serve the pinned Syncfusion scripts, styles, and fonts from a trusted internal source instead of the sample CDN, and restrict outbound access to what the deployment needs.

The service checks file extensions, ZIP package structure, and size before conversion. It limits concurrent document processing and returns errors without exposing document content. Uploads and generated data stay in request-scoped memory, with no public download paths, saved upload files, or response caching. Disable proxy and application request-body logging and proxy disk buffering for these routes.

## Service interfaces

| Route | Multipart fields | Response |
| --- | --- | --- |
| `POST /api/documenteditor/Compare` | `original`, `revised` | JSON with `original` and `comparison` SFDT objects |
| `POST /api/documenteditor/Pdf` | `document` | PDF attachment |

Both routes require `X-Document-Review: 1`. The Node.js 22 smoke test in `server/smoke-test.mjs` checks invalid uploads, the request guard, the returned tracked revisions, and PDF output. It accepts `REVIEW_TEST_URL` to target the running sample service.

## Customer validation before production use

The fictional files verify this exercise, not comparison fidelity for RIXBUILD’s documents. Test representative, authorized customer DOCX files on the intended Windows host before making a production suitability claim. Include the layouts and features the customer actually uses, such as tables, numbering, images, headers, and existing revisions. Check expected changes and unchanged content, accept and reject revisions, reopen the exported DOCX in Word, and inspect the rendered PDF for layout and font differences.

## Reference implementations

- [Suggestion review server](https://github.com/SyncfusionExamples/react-docx-editor-suggestion-review/tree/master/Server-Side)
- [ASP.NET Core Document Editor web service](https://github.com/SyncfusionExamples/EJ2-Document-Editor-Web-Services/tree/master/ASP.NET%20Core)
