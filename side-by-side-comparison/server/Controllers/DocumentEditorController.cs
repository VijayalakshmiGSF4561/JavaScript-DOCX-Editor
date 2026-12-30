using System.IO.Compression;
using Microsoft.AspNetCore.Mvc;
using Newtonsoft.Json;
using Syncfusion.DocIO;
using Syncfusion.DocIO.DLS;
using Syncfusion.DocIORenderer;
using Editor = Syncfusion.EJ2.DocumentEditor;

namespace SyncfusionDocument.Controllers;

[Route("api/[controller]")]
public class DocumentEditorController : Controller
{
    internal const int MaxFileBytes = 10 * 1024 * 1024;

    [HttpPost("Compare")]
    public async Task<IActionResult> Compare()
    {
        if (!Request.HasFormContentType) throw new InvalidDataException();
        var files = (await Request.ReadFormAsync(HttpContext.RequestAborted)).Files;
        if (files.Count != 2) throw new InvalidDataException();
        using var original = ReadDocx(files.GetFile("original"));
        using var revised = ReadDocx(files.GetFile("revised"));
        var originalSfdt = ToSfdt(original);
        using var originalWord = new WordDocument(original, FormatType.Docx);
        using var revisedWord = new WordDocument(revised, FormatType.Docx);
        originalWord.Compare(revisedWord, "Comparison", DateTime.UtcNow);
        using var compared = new MemoryStream();
        originalWord.Save(compared, FormatType.Docx);
        return Content($"{{\"original\":{originalSfdt},\"comparison\":{ToSfdt(compared)}}}", "application/json");
    }

    [HttpPost("Pdf")]
    public async Task<IActionResult> Pdf()
    {
        if (!Request.HasFormContentType) throw new InvalidDataException();
        var files = (await Request.ReadFormAsync(HttpContext.RequestAborted)).Files;
        if (files.Count != 1) throw new InvalidDataException();
        using var input = ReadDocx(files.GetFile("document"));
        using var document = new WordDocument(input, FormatType.Docx);
        using var renderer = new DocIORenderer();
        using var pdf = renderer.ConvertToPDF(document);
        using var output = new MemoryStream();
        pdf.Save(output);
        return File(output.ToArray(), "application/pdf", "reviewed-document.pdf");
    }

    private static Stream ReadDocx(IFormFile? file)
    {
        if (file is null || file.Length is <= 0 or > MaxFileBytes ||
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

    private static string ToSfdt(Stream input)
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
}
