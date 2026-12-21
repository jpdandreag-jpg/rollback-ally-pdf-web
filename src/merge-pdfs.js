import { PDFDocument, PDFSignature, PDFName } from 'pdf-lib';

export function mergedFileName(value) {
  const name = String(value ?? '').trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\.pdf$/i, '').replace(/[. ]+$/g, '').trim();
  return (name || 'documentos-unidos') + '.pdf';
}

/**
 * Merge all pages, in the exact supplied file order, entirely in memory.
 * Do not save partial results or alter the source File objects.
 */
export async function mergePdfs(files, onProgress = () => {}) {
  if (files.length < 2) throw new Error('Selecciona al menos dos archivos PDF.');
  const output = await PDFDocument.create();
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress(i + 1, files.length, file.name);
    try {
      const source = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
      if (source.isEncrypted) throw new Error('El PDF está protegido o cifrado.');
      if (source.catalog.AcroForm()?.has(PDFName.of('XFA'))) {
        throw new Error('Contiene un formulario XFA no compatible con la unión.');
      }
      const form = source.getForm();
      const fields = form.getFields();
      if (fields.some(field => field instanceof PDFSignature)) {
        throw new Error('Contiene un campo de firma digital. No se puede conservar su validez al unir el PDF.');
      }
      if (fields.length) form.flatten();
      const indices = source.getPageIndices();
      if (!indices.length) throw new Error('No contiene páginas.');
      const copied = await output.copyPages(source, indices);
      for (const page of copied) output.addPage(page);
    } catch (error) {
      throw new Error('No se pudo unir "' + file.name + '": ' + (error.message || error));
    }
  }
  const bytes = await output.save();
  return { bytes, pageCount: output.getPageCount() };
}
