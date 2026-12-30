import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';

const base = process.env.REVIEW_TEST_URL ?? 'http://127.0.0.1:5087';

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

const original = await readFile(new URL('../documents/subcontract-v1.docx', import.meta.url));
const revised = await readFile(new URL('../documents/subcontract-v2.docx', import.meta.url));
const files = [['original', 'original.docx', original], ['revised', 'revised.docx', revised]];
assert.equal((await upload('Compare', files, false)).status, 403);
assert.equal((await upload('Compare', [['original', 'original.txt', original], files[1]])).status, 400);
assert.equal((await upload('Compare', [['original', 'original.docx', 'not a docx'], files[1]])).status, 400);
assert.equal((await upload('Compare', [['original', 'original.docx', Buffer.alloc(10 * 1024 * 1024 + 1)], files[1]])).status, 400);
const response = await upload('Compare', files);
assert.equal(response.status, 200);
assert.equal(response.headers.get('cache-control'), 'no-store');
const comparison = await response.json();
const baseline = sfdt(comparison.original);
const tracked = sfdt(comparison.comparison);
assert.ok(!baseline.r?.length);
const paragraphs = tracked.sec.flatMap(section => section.b.map(block => block.i));
const types = new Map(tracked.r.map(revision => [revision.rid, revision.rt]));
assert.deepEqual(paragraphs.flat().filter(run => run.rids).map(run =>
    [run.tlp, run.rids.map(id => types.get(id))]), [
    ['€86,000', [2]], ['€92,500', [1]], ['30 June', [2]], ['15 July', [1]]
]);
for (const clause of ['Retention:', 'Warranty:']) {
    const before = baseline.sec.flatMap(section => section.b).find(block => block.i[0].tlp.startsWith(clause));
    const after = paragraphs.find(runs => runs[0].tlp.startsWith(clause));
    assert.ok(before && after);
    assert.deepEqual(after, before.i);
}
const pdf = await upload('Pdf', [['document', 'reviewed.docx', revised]]);
assert.equal(pdf.status, 200);
assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
console.log('Compare, tracked revisions, invalid uploads, request guard, and PDF export passed.');
