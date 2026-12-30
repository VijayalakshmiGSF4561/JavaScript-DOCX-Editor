using System.IO.Compression;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.FileProviders;
using Newtonsoft.Json;
using Syncfusion.DocIO;
using Syncfusion.DocIO.DLS;
using Syncfusion.DocIORenderer;
using Editor = Syncfusion.EJ2.DocumentEditor;

const int maxFileBytes = 10 * 1024 * 1024;
const int maxRequestBytes = 2 * maxFileBytes + 64 * 1024;
var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseSetting("urls", builder.Configuration["urls"] ?? "http://127.0.0.1:5087");
builder.Configuration["AllowedHosts"] ??= "localhost;127.0.0.1;[::1]";
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = maxRequestBytes);
builder.Services.Configure<FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = maxRequestBytes;
    // Keep all accepted request bodies in memory, including invalid files within the request limit.
    options.MemoryBufferThreshold = maxRequestBytes;
});
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("documents", _ => RateLimitPartition.GetConcurrencyLimiter("documents", _ => new()
    {
        PermitLimit = 2,
        QueueLimit = 0
    }));
});
if (builder.Configuration["SYNCFUSION_LICENSE_KEY"] is { Length: > 0 } license)
    Syncfusion.Licensing.SyncfusionLicenseProvider.RegisterLicense(license);

var app = builder.Build();
var assets = new PhysicalFileProvider(Path.Combine(AppContext.BaseDirectory, "wwwroot"));
app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = assets });
app.UseStaticFiles(new StaticFileOptions { FileProvider = assets });
app.UseRateLimiter();

var api = app.MapGroup("/api/documenteditor").RequireRateLimiting("documents");
api.AddEndpointFilter(async (context, next) =>
{
    var http = context.HttpContext;
    http.Response.Headers.CacheControl = "no-store";
    // Cross-origin forms cannot set this header, and this service does not enable CORS.
    if (http.Request.Headers["X-Document-Review"] != "1")
        return Results.StatusCode(StatusCodes.Status403Forbidden);
    try
    {
        return await next(context);
    }
    catch (InvalidDataException)
    {
        return Results.BadRequest(new { message = "Upload valid DOCX files, up to 10 MiB each." });
    }
    catch (BadHttpRequestException error)
    {
        return Results.Json(new { message = "The upload could not be read or exceeds the request limit." }, statusCode: error.StatusCode);
    }
    catch (Exception error) when (error is not OperationCanceledException)
    {
        app.Logger.LogWarning("Document processing failed ({ErrorType}).", error.GetType().Name);
        return Results.UnprocessableEntity(new { message = "The document could not be processed. Check that it opens in Word and is not encrypted." });
    }
});

api.MapPost("/Compare", async (HttpRequest request) =>
{
    if (!request.HasFormContentType) throw new InvalidDataException();
    var files = (await request.ReadFormAsync(request.HttpContext.RequestAborted)).Files;
    if (files.Count != 2) throw new InvalidDataException();
    using var original = ReadDocx(files.GetFile("original"));
    using var revised = ReadDocx(files.GetFile("revised"));
    var originalSfdt = ToSfdt(original);
    using var originalWord = new WordDocument(original, FormatType.Docx);
    using var revisedWord = new WordDocument(revised, FormatType.Docx);
    originalWord.Compare(revisedWord, "Comparison", DateTime.UtcNow);
    using var compared = new MemoryStream();
    originalWord.Save(compared, FormatType.Docx);
    return Results.Content($"{{\"original\":{originalSfdt},\"comparison\":{ToSfdt(compared)}}}", "application/json");
});

api.MapPost("/Pdf", async (HttpRequest request) =>
{
    if (!request.HasFormContentType) throw new InvalidDataException();
    var files = (await request.ReadFormAsync(request.HttpContext.RequestAborted)).Files;
    if (files.Count != 1) throw new InvalidDataException();
    using var input = ReadDocx(files.GetFile("document"));
    using var document = new WordDocument(input, FormatType.Docx);
    using var renderer = new DocIORenderer();
    using var pdf = renderer.ConvertToPDF(document);
    using var output = new MemoryStream();
    pdf.Save(output);
    return Results.File(output.ToArray(), "application/pdf", "reviewed-document.pdf");
});

app.Run();

static Stream ReadDocx(IFormFile? file)
{
    if (file is null || file.Length is <= 0 or > maxFileBytes ||
        !string.Equals(Path.GetExtension(file.FileName), ".docx", StringComparison.OrdinalIgnoreCase))
        throw new InvalidDataException();

    var input = new MemoryStream((int)file.Length);
    try
    {
        file.CopyTo(input);
        input.Position = 0;
        using var package = new ZipArchive(input, ZipArchiveMode.Read, leaveOpen: true);
        if (package.Entries.Count > 2048 || package.Entries.Sum(entry => entry.Length) > 64L * 1024 * 1024 ||
            package.GetEntry("[Content_Types].xml") is null || package.GetEntry("word/document.xml") is null ||
            package.GetEntry("word/vbaProject.bin") is not null)
            throw new InvalidDataException();
        input.Position = 0;
        return input;
    }
    catch
    {
        input.Dispose();
        throw;
    }
}

static string ToSfdt(Stream input)
{
    input.Position = 0;
    var document = Editor.WordDocument.Load(input, Editor.FormatType.Docx);
    try
    {
        return JsonConvert.SerializeObject(document);
    }
    finally
    {
        document.Dispose();
        input.Position = 0;
    }
}
