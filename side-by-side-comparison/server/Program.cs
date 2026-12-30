using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.FileProviders;
using SyncfusionDocument.Controllers;

const int maxRequestBytes = 2 * DocumentEditorController.MaxFileBytes + 64 * 1024;
var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseSetting("urls", builder.Configuration["urls"] ?? "http://127.0.0.1:5087");
builder.Configuration["AllowedHosts"] ??= "localhost;127.0.0.1;[::1]";
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = maxRequestBytes);
builder.Services.AddControllers();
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

app.UseWhen(http => http.Request.Path.StartsWithSegments("/api/documenteditor"), branch => branch.Use(async (http, next) =>
{
    http.Response.Headers.CacheControl = "no-store";
    // Cross-origin forms cannot set this header, and this service does not enable CORS.
    if (http.Request.Headers["X-Document-Review"] != "1")
    {
        http.Response.StatusCode = StatusCodes.Status403Forbidden;
        return;
    }
    try
    {
        await next(http);
    }
    catch (InvalidDataException)
    {
        http.Response.StatusCode = StatusCodes.Status400BadRequest;
        await http.Response.WriteAsJsonAsync(new { message = "Upload valid DOCX files, up to 10 MiB each." });
    }
    catch (BadHttpRequestException error)
    {
        http.Response.StatusCode = error.StatusCode;
        await http.Response.WriteAsJsonAsync(new { message = "The upload could not be read or exceeds the request limit." });
    }
    catch (Exception error) when (error is not OperationCanceledException)
    {
        app.Logger.LogWarning("Document processing failed ({ErrorType}).", error.GetType().Name);
        http.Response.StatusCode = StatusCodes.Status422UnprocessableEntity;
        await http.Response.WriteAsJsonAsync(new { message = "The document could not be processed. Check that it opens in Word and is not encrypted." });
    }
}));

app.MapControllers().RequireRateLimiting("documents");
app.Run();
