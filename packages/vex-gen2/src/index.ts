export { CLASSES, DOCS_BASE, FUNCTIONS, PROGRAM_HEADER, SMART_PORTS } from './spec';
export {
  MODEL,
  symbolTable,
  typeOfPath,
  resolveCallable,
  type Callable,
  type Param,
} from './model';
export { SNIPPETS, type Snippet } from './snippets';
export { analyze, quickFixes, type Diagnostic, type QuickFix } from './analyze';
export {
  callContext,
  complete,
  hoverAt,
  signatureAt,
  type Completion,
  type CompletionKind,
  type HoverInfo,
  type SignatureInfo,
} from './intellisense';
