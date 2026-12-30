import assert from 'node:assert/strict';
import { crc32, inflateRawSync } from 'node:zlib';

const base = process.env.REVIEW_TEST_URL ?? 'http://127.0.0.1:5087';

function docx(text) {
    const parts = {
        '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        'word/document.xml': `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`
    };
    // Build a ZIP with stored entries so the test needs no external packages or fixtures.
    const entries = [];
    const directory = [];
    let offset = 0;
    for (const [path, xml] of Object.entries(parts)) {
        const name = Buffer.from(path);
        const data = Buffer.from(xml);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50);
        local.writeUInt16LE(20, 4);
        local.writeUInt32LE(crc32(data), 14);
        local.writeUInt32LE(data.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(name.length, 26);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50);
        central.writeUInt16LE(20, 4);
        local.copy(central, 6, 4, 30);
        central.writeUInt32LE(offset, 42);
        entries.push(local, name, data);
        directory.push(central, name);
        offset += local.length + name.length + data.length;
    }
    const centralDirectory = Buffer.concat(directory);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50);
    end.writeUInt16LE(Object.keys(parts).length, 8);
    end.writeUInt16LE(Object.keys(parts).length, 10);
    end.writeUInt32LE(centralDirectory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...entries, centralDirectory, end]);
}

function upload(action, files, guarded = true) {
    const body = new FormData();
    for (const [field, name, data] of files) body.append(field, new Blob([data]), name);
    return fetch(`${base}/api/documenteditor/${action}`, {
        method: 'POST', body, headers: guarded ? { 'X-Document-Review': '1' } : {}
    });
}

function sfdt(document) {
    // Optimized SFDT stores a single deflated `sfdt` entry in a base64 ZIP.
    const zip = Buffer.from(document.sfdt, 'base64');
    const start = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28);
    return JSON.parse(inflateRawSync(zip.subarray(start, start + zip.readUInt32LE(18))));
}

const original = docx('The original text.');
const revised = docx('The revised text.');
const files = [['original', 'original.docx', original], ['revised', 'revised.docx', revised]];
assert.equal((await upload('Compare', files, false)).status, 403);
assert.equal((await upload('Compare', [['original', 'original.txt', original], files[1]])).status, 400);
assert.equal((await upload('Compare', [['original', 'original.docx', 'not a docx'], files[1]])).status, 400);
assert.equal((await upload('Compare', [['original', 'original.docx', Buffer.alloc(10 * 1024 * 1024 + 1)], files[1]])).status, 400);
const response = await upload('Compare', files);
assert.equal(response.status, 200);
assert.equal(response.headers.get('cache-control'), 'no-store');
const comparison = await response.json();
assert.ok(!sfdt(comparison.original).r?.length);
assert.ok(sfdt(comparison.comparison).r.length >= 2);
const pdf = await upload('Pdf', [['document', 'reviewed.docx', revised]]);
assert.equal(pdf.status, 200);
assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
console.log('Compare, tracked revisions, invalid uploads, request guard, and PDF export passed.');
