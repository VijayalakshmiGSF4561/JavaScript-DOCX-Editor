var originalInput = document.getElementById('originalFileInput');
var revisedInput = document.getElementById('revisedFileInput');
var statusLine = document.getElementById('status');
var busy = false;
var ready = false;

var example = new ej.buttons.Button({}, '#exampleButton');
var compare = new ej.buttons.Button({ isPrimary: true, disabled: true }, '#compareButton');
var review = new ej.buttons.Button({ disabled: true }, '#showRevisionsButton');
var download = new ej.buttons.Button({ disabled: true }, '#downloadButton');
var pdf = new ej.buttons.Button({ disabled: true }, '#pdfButton');

ej.documenteditor.DocumentEditorContainer.Inject(ej.documenteditor.Toolbar);

var left = new ej.documenteditor.DocumentEditorContainer({
    enableToolbar: false, showPropertiesPane: false, restrictEditing: true, height: '100%'
});
var right = new ej.documenteditor.DocumentEditorContainer({
    enableToolbar: true, toolbarItems: ['Comments'], showPropertiesPane: false,
    enableComment: true, currentUser: 'Reviewer', height: '100%'
});
left.appendTo('#editorContainer1');
right.appendTo('#editorContainer2');
var original = left.documentEditor;
var result = right.documentEditor;
original.isReadOnly = result.isReadOnly = true;

[original, result].forEach(function (editor) {
    editor.beforeXmlHttpRequestSend = function (args) { args.cancel = true; };
});

var synchronizing = false;
function sync(source, target) {
    if (!ready || synchronizing || typeof source.selection.getScrollPosition !== 'function' ||
        typeof target.selection.setScrollPosition !== 'function') return;
    var position = source.selection.getScrollPosition();
    var current = target.selection.getScrollPosition();
    if (current.scrollTop === position.scrollTop) return;
    synchronizing = true;
    target.selection.setScrollPosition({ scrollTop: position.scrollTop });
    requestAnimationFrame(function () { synchronizing = false; });
}
original.viewChange = function () { sync(original, result); };
result.viewChange = function () { sync(result, original); };

function status(message, error) {
    statusLine.textContent = message;
    statusLine.dataset.error = error ? 'true' : 'false';
}

function updateControls() {
    example.disabled = originalInput.disabled = revisedInput.disabled = busy;
    compare.disabled = busy || !originalInput.files.length || !revisedInput.files.length;
    review.disabled = download.disabled = pdf.disabled = busy || !ready;
}

function clearReview() {
    ready = false;
    original.openBlank();
    result.openBlank();
    result.isReadOnly = true;
}

function changeFile(event) {
    var input = event.target;
    var file = input.files[0];
    clearReview();
    if (file && (!/\.docx$/i.test(file.name) || !file.size || file.size > 10 * 1024 * 1024)) {
        input.value = '';
        status('Choose a non-empty DOCX file no larger than 10 MiB.', true);
    } else {
        status(originalInput.files.length && revisedInput.files.length ?
            'Both files are ready to compare.' : 'Choose an original and a revised document to begin.');
    }
    updateControls();
}
originalInput.addEventListener('change', changeFile);
revisedInput.addEventListener('change', changeFile);

example.element.addEventListener('click', async function () {
    if (ready && !window.confirm('Replace the current review and discard any unsaved changes?')) return;
    busy = true;
    updateControls();
    status('Loading the fictional subcontract files…');
    try {
        var names = ['subcontract-v1.docx', 'subcontract-v2.docx'];
        var files = await Promise.all(names.map(async function (name) {
            var response = await fetch('./documents/' + name);
            if (!response.ok) throw new Error('The sample documents could not be loaded.');
            return new File([await response.blob()], name);
        }));
        [originalInput, revisedInput].forEach(function (input, index) {
            var selection = new DataTransfer();
            selection.items.add(files[index]);
            input.files = selection.files;
        });
        clearReview();
        status('Fictional subcontract files loaded. Select Compare documents to review them.');
    } catch (error) {
        status(error.message, true);
    } finally {
        busy = false;
        updateControls();
    }
});

async function post(action, form) {
    var response = await fetch('/api/documenteditor/' + action, {
        method: 'POST', body: form, headers: { 'X-Document-Review': '1' }, mode: 'same-origin'
    });
    if (!response.ok) {
        var problem = await response.json().catch(function () { return {}; });
        throw new Error(problem.message || (response.status === 429 ? 'The service is busy. Try again.' : 'The document service could not finish the request.'));
    }
    return response;
}

compare.element.addEventListener('click', async function () {
    if (ready && !window.confirm('Replace the current review and discard any unsaved changes?')) return;
    busy = true;
    clearReview();
    updateControls();
    status('Comparing documents…');
    try {
        var form = new FormData();
        form.append('original', originalInput.files[0]);
        form.append('revised', revisedInput.files[0]);
        var documents = await (await post('Compare', form)).json();
        original.open(JSON.stringify(documents.original));
        result.isReadOnly = false;
        result.open(JSON.stringify(documents.comparison));
        result.enableTrackChanges = true;
        result.showRevisions = result.revisions.length > 0;
        ready = true;
        status(result.revisions.length ?
            'Use the review pane to inspect, accept, or reject each change. Select text and choose Comments to add a note.' :
            'No tracked changes found. You can comment, save the DOCX, or export a PDF.');
    } catch (error) {
        clearReview();
        status(error.message, true);
    } finally {
        busy = false;
        updateControls();
    }
});

review.element.addEventListener('click', function () { result.showRevisions = true; });

function approved() {
    if (result.revisions.length === 0) return true;
    result.showRevisions = true;
    status('Accept or reject all tracked changes before saving an approved copy.', true);
    return false;
}

download.element.addEventListener('click', function () {
    if (approved()) result.save('approved-document', 'Docx');
});

pdf.element.addEventListener('click', async function () {
    if (!approved()) return;
    busy = true;
    updateControls();
    status('Exporting PDF…');
    try {
        var form = new FormData();
        form.append('document', await result.saveAsBlob('Docx'), 'approved-document.docx');
        var blob = await (await post('Pdf', form)).blob();
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = 'approved-document.pdf';
        link.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        status('PDF downloaded.');
    } catch (error) {
        status(error.message, true);
    } finally {
        busy = false;
        updateControls();
    }
});
