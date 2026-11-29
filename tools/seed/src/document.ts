/**
 * Gera um PDF mínimo (PDF 1.4, uma página A4) com o texto de demonstração.
 * Evita depender de arquivos binários no repositório para os documentos de KYC.
 */

/** Escapa texto para uma string literal de PDF (apenas ASCII). */
function pdfText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/([\\()])/g, '\\$1');
}

export function buildDemoDocumentPdf(fullName: string, cpf: string): Buffer {
  const lines = [
    { size: 20, y: 760, text: 'NEXPAY - DOCUMENTO DE DEMONSTRACAO' },
    { size: 12, y: 720, text: 'Arquivo ficticio gerado pelo seed. Nao e um documento real.' },
    { size: 14, y: 670, text: `Nome: ${fullName}` },
    {
      size: 14,
      y: 645,
      text: `CPF: ${cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')}`,
    },
  ];
  const content = lines
    .map((line) => `BT /F1 ${line.size} Tf 60 ${line.y} Td (${pdfText(line.text)}) Tj ET`)
    .join('\n');

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}
