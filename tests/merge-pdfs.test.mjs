import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, degrees, PDFName, PDFString } from 'pdf-lib';
import { mergePdfs, mergedFileName } from '../src/merge-pdfs.js';

async function makePdf(name, sizes) {
  const pdf = await PDFDocument.create();
  for (const [width, height, rotation = 0] of sizes) {
    const page = pdf.addPage([width, height]);
    page.setRotation(degrees(rotation));
    page.drawText(name, { x: 20, y: 20 });
  }
  return new File([await pdf.save()], name, { type: 'application/pdf' });
}

test('merges multiple PDFs in selected order with original size and rotation', async () => {
  const one = await makePdf('one.pdf', [[200, 300], [300, 400, 90]]);
  const two = await makePdf('two.pdf', [[500, 700]]);
  const three = await makePdf('three.pdf', [[600, 500]]);
  const progress = [];
  const result = await mergePdfs([two, one, three], (i, total, name) => progress.push([i,total,name]));
  assert.equal(result.pageCount, 4);
  const merged = await PDFDocument.load(result.bytes);
  assert.deepEqual(merged.getPages().map(p => [p.getWidth(), p.getHeight(), p.getRotation().angle]),
    [[500,700,0],[200,300,0],[300,400,90],[600,500,0]]);
  assert.deepEqual(progress, [[1,3,'two.pdf'],[2,3,'one.pdf'],[3,3,'three.pdf']]);
  assert.equal((await PDFDocument.load(await one.arrayBuffer())).getPageCount(), 2);
});

test('flattens form values into page contents, leaving source form intact', async () => {
  const source = await PDFDocument.create();
  const page = source.addPage([300, 400]);
  const field = source.getForm().createTextField('name');
  field.setText('Rollback Ally');
  field.addToPage(page, { x: 20, y: 100, width: 150, height: 30 });
  const file = new File([await source.save()], 'form.pdf', {type:'application/pdf'});
  const other = await makePdf('second.pdf', [[100, 200]]);
  const merged = await PDFDocument.load((await mergePdfs([file,other])).bytes);
  assert.equal(merged.getForm().getFields().length, 0);
  const xobjects = merged.getPage(0).node.Resources().lookup(PDFName.of('XObject'));
  assert.ok(xobjects.keys().length > 0);
  assert.equal((await PDFDocument.load(await file.arrayBuffer())).getForm().getTextField('name').getText(), 'Rollback Ally');
});

test('rejects insufficient inputs and corrupt documents without a partial PDF', async () => {
  const valid = await makePdf('valid.pdf', [[100, 200]]);
  await assert.rejects(mergePdfs([valid]), /al menos dos/);
  await assert.rejects(mergePdfs([valid,new File(['not a pdf'],'corrupt.pdf')]), /corrupt\.pdf/);
});

test('output filename has one pdf extension and excludes unsafe separators', () => {
  assert.equal(mergedFileName(' Contrato final.PDF '), 'Contrato final.pdf');
  assert.equal(mergedFileName('A/B'), 'A_B.pdf');
  assert.equal(mergedFileName('.pdf'), 'documentos-unidos.pdf');
});

test('does not silently discard XFA or cryptographic signature fields', async () => {
  const other = await makePdf('regular.pdf', [[100, 200]]);
  const xfa = await PDFDocument.create();
  xfa.addPage();
  xfa.catalog.getOrCreateAcroForm().dict.set(PDFName.of('XFA'), PDFString.of('synthetic XFA'));
  const xfaFile = new File([await xfa.save({updateFieldAppearances:false})], 'xfa.pdf');
  await assert.rejects(mergePdfs([other,xfaFile]), /XFA/);
  const signature = await PDFDocument.create();
  signature.addPage();
  const field = signature.context.obj({ FT: 'Sig', T: PDFString.of('Signature') });
  signature.catalog.getOrCreateAcroForm().addField(signature.context.register(field));
  const sigFile = new File([await signature.save({updateFieldAppearances:false})], 'signature.pdf');
  await assert.rejects(mergePdfs([other,sigFile]), /firma digital/);
});
