import base64
import io
import json
import os
import urllib.error
import urllib.request
import zipfile

base = os.environ.get('REVIEW_TEST_URL', 'http://127.0.0.1:5087')


def docx(text):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as package:
        package.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        package.writestr('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
        package.writestr('word/document.xml', f'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>')
    return buffer.getvalue()


def upload(action, files, header=True):
    boundary = 'review-smoke-test'
    body = b''.join(f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; filename="{name}"\r\n\r\n'.encode() + content + b'\r\n' for field, name, content in files)
    headers = {'Content-Type': f'multipart/form-data; boundary={boundary}'}
    if header:
        headers['X-Document-Review'] = '1'
    request = urllib.request.Request(f'{base}/api/documenteditor/{action}', body + f'--{boundary}--\r\n'.encode(), headers)
    try:
        with urllib.request.urlopen(request) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.read()


original = docx('The original text.')
revised = docx('The revised text.')
files = [('original', 'original.docx', original), ('revised', 'revised.docx', revised)]
assert upload('Compare', files, header=False)[0] == 403
assert upload('Compare', [('original', 'original.txt', original), files[1]])[0] == 400
assert upload('Compare', [('original', 'original.docx', b'not a docx'), files[1]])[0] == 400
assert upload('Compare', [('original', 'original.docx', b'x' * (10 * 1024 * 1024 + 1)), files[1]])[0] == 400
status, payload = upload('Compare', files)
assert status == 200, (status, payload)
comparison = json.loads(payload)
def sfdt(document):
    with zipfile.ZipFile(io.BytesIO(base64.b64decode(document['sfdt']))) as package:
        return json.loads(package.read('sfdt'))


assert not sfdt(comparison['original']).get('r')
assert len(sfdt(comparison['comparison'])['r']) >= 2
status, payload = upload('Pdf', [('document', 'reviewed.docx', revised)])
assert status == 200 and payload.startswith(b'%PDF-'), (status, payload[:200])
print('Compare, tracked revisions, invalid uploads, request guard, and PDF export passed.')
