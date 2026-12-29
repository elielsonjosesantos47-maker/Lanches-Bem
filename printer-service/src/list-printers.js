import { getDefaultPrinter, getPrinters } from 'pdf-to-printer';

try {
  const [printers, defaultPrinter] = await Promise.all([getPrinters(), getDefaultPrinter()]);
  if (!printers.length) {
    console.log('Nenhuma impressora foi encontrada pelo Windows. Instale o driver e conecte a impressora USB.');
    process.exitCode = 1;
  } else {
    console.log('\nImpressoras disponíveis no Windows:\n');
    for (const printer of printers) {
      const isDefault = printer.name === defaultPrinter?.name;
      console.log(`${isDefault ? '* ' : '  '}${printer.name}`);
    }
    console.log('\nCopie o nome exato da Oasis para PRINTER_NAME no arquivo .env.');
  }
} catch (error) {
  console.error('Não foi possível consultar as impressoras do Windows:', error.message);
  process.exitCode = 1;
}
