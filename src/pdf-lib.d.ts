// The browser build bundles tslib; Metro does not resolve the older package's tslib default import.
declare module 'pdf-lib/dist/pdf-lib.esm.min.js' {
  export { PDFDocument, PageSizes } from 'pdf-lib';
}
